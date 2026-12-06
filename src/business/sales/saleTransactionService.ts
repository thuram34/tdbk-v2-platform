import type { SecurityContext } from '../../kernel/types';
import type { ExperienceEntityRecord } from '../../experience/types';
import { KernelError } from '../../kernel/errors/kernelErrors';
import { firestoreClient } from '../../persistence/firestore/firestoreClient';
import { outboxEngine } from '../../orchestration/outbox/outboxEngine';
import { rbacEngine } from '../../kernel/authorization/rbacEngine';
import { dbkCapabilityManager } from '../../capability/dbkCapabilityManager';

export interface SaleItemInput {
  inventoryRecordId: string;
  quantity: number;
}

export interface ExecuteSaleInput {
  saleId: string;
  items: SaleItemInput[];
  paymentStatus?: 'PAID' | 'PENDING' | 'CREDIT';
  paymentMethod?: 'CASH' | 'MPESA' | 'CARD' | 'BANK_TRANSFER' | 'CREDIT';
  paymentReference?: string;
  customerName?: string;
  notes?: string;
}

export interface ExecuteSaleResult {
  saleId: string;
  totalAmountKes: number;
  totalCostKes?: number;
  grossProfitKes?: number;
  currency: 'KES';
  status: 'COMPLETED';
  idempotent: boolean;
  eventId: string;
}

const INVENTORY_CAPABILITY = 'stock_control';
const SALE_CAPABILITY = 'sales_counter';

function entityPath(
  tenantId: string,
  capabilityId: string,
  recordId: string,
): string {
  return `/tenants/${tenantId}/entities/${capabilityId}/records/${recordId}`;
}

function fail(message: string, requestId: string): never {
  throw new KernelError('VALIDATION_ERROR', message, 400, requestId);
}

function asRecord(value: unknown): ExperienceEntityRecord {
  if (!value || typeof value !== 'object') {
    throw new Error('Expected an ExperienceEntityRecord');
  }

  return value as ExperienceEntityRecord;
}

export class SaleTransactionService {
  async executeSale(
    context: SecurityContext,
    dbkId: string,
    input: ExecuteSaleInput,
  ): Promise<ExecuteSaleResult> {
    const tenantId = context.tenantContext?.tenantId ?? dbkId;
    const branchId = context.branchContext?.branchId;

    if (!branchId) {
      fail(
        'An active branch is required to execute a sale.',
        context.requestId,
      );
    }

    if (tenantId !== dbkId) {
      fail(
        'Sale tenant does not match the target business.',
        context.requestId,
      );
    }

    const authorization = await rbacEngine.authorizeAsync(
      context.principal,
      'execute',
      'sales:transaction',
      {
        tenantId,
        branchId,
        requiredPermission: 'execute:sales',
        requestId: context.requestId,
      },
    );
    if (!authorization.allowed) {
      throw new KernelError('AUTHORIZATION_ERROR', authorization.reason, 403, context.requestId);
    }

    await dbkCapabilityManager.assertCapabilityOperational(
      context,
      dbkId,
      SALE_CAPABILITY,
      'EXECUTE_SALE',
    );

    if (
      !input?.saleId ||
      !/^[A-Za-z0-9_-]{3,120}$/.test(input.saleId)
    ) {
      fail(
        'saleId must be 3-120 characters using letters, numbers, "_" or "-".',
        context.requestId,
      );
    }

    if (!Array.isArray(input.items) || input.items.length === 0) {
      fail(
        'A sale must contain at least one item.',
        context.requestId,
      );
    }

    const uniqueItems = new Map<string, number>();

    for (const item of input.items) {
      if (!item?.inventoryRecordId) {
        fail(
          'Each sale item requires inventoryRecordId.',
          context.requestId,
        );
      }

      if (!/^[A-Za-z0-9_-]{1,120}$/.test(item.inventoryRecordId)) {
        fail('Inventory record ID contains unsupported characters.', context.requestId);
      }

      if (!Number.isInteger(item.quantity) || item.quantity <= 0) {
        fail(
          'Each sale item quantity must be a positive integer.',
          context.requestId,
        );
      }

      uniqueItems.set(
        item.inventoryRecordId,
        (uniqueItems.get(item.inventoryRecordId) ?? 0) +
          item.quantity,
      );
    }

    // Reject disabled credit inputs before deriving the supported payment unions.
    // This keeps CREDIT explicitly unsupported without weakening the runtime contract.
    if (input.paymentMethod === 'CREDIT' || input.paymentStatus === 'CREDIT') {
      fail('Customer credit is disabled until customer accounts, limits and receivables controls are configured.', context.requestId);
    }
    const paymentStatus = input.paymentStatus ?? 'PENDING';
    const paymentMethod = input.paymentMethod ?? 'CASH';
    const paymentReference = input.paymentReference?.trim();
    if (!['CASH', 'MPESA', 'CARD', 'BANK_TRANSFER'].includes(paymentMethod)) {
      fail('Unsupported payment method.', context.requestId);
    }
    if (paymentMethod === 'MPESA' && paymentStatus === 'PAID') {
      fail('M-Pesa payments must remain pending until a verified payment callback is reconciled.', context.requestId);
    }
    if (paymentReference && paymentReference.length > 120) {
      fail('Payment reference must not exceed 120 characters.', context.requestId);
    }
    const requestFingerprint = JSON.stringify({
      items: [...uniqueItems]
        .map(([inventoryRecordId, quantity]) => ({ inventoryRecordId, quantity }))
        .sort((a, b) => a.inventoryRecordId.localeCompare(b.inventoryRecordId)),
      paymentStatus,
      paymentMethod,
      paymentReference: paymentReference ?? null,
      customerName: input.customerName?.trim() || null,
      notes: input.notes?.trim() || null,
    });

    const salePath = entityPath(
      tenantId,
      SALE_CAPABILITY,
      input.saleId,
    );
    const eventId = `sale-${input.saleId}`;

    return firestoreClient.runTransaction(async (transaction) => {
      /*
       * The sale ID is the idempotency key.
       *
       * If the same command is retried after a successful transaction,
       * the existing sale is returned and stock is NOT deducted again.
       */
      const existing = await transaction.get(salePath);

      if (existing) {
        const existingRecord = asRecord(existing);
        const existingAttributes = existingRecord.attributes ?? {};
        const existingFingerprint = existingAttributes.requestFingerprint;
        if (typeof existingFingerprint === 'string') {
          if (existingFingerprint !== requestFingerprint) {
            fail('This sale ID has already been committed with different sale details.', context.requestId);
          }
        } else {
          const existingItems = Array.isArray(existingAttributes.items)
            ? existingAttributes.items as Array<Record<string, unknown>>
            : [];
          const existingShape = existingItems
            .map((item) => ({ inventoryRecordId: String(item.inventoryRecordId), quantity: Number(item.quantity) }))
            .sort((a, b) => a.inventoryRecordId.localeCompare(b.inventoryRecordId));
          const requestedShape = [...uniqueItems]
            .map(([inventoryRecordId, quantity]) => ({ inventoryRecordId, quantity }))
            .sort((a, b) => a.inventoryRecordId.localeCompare(b.inventoryRecordId));
          if (JSON.stringify(existingShape) !== JSON.stringify(requestedShape)) {
            fail('This sale ID has already been committed with a different cart.', context.requestId);
          }
          if (existingAttributes.paymentMethod && existingAttributes.paymentMethod !== paymentMethod) {
            fail('This sale ID has already been committed with a different payment method.', context.requestId);
          }
          if (existingAttributes.paymentStatus && existingAttributes.paymentStatus !== paymentStatus) {
            fail('This sale ID has already been committed with a different payment status.', context.requestId);
          }
          if (existingAttributes.paymentReference && existingAttributes.paymentReference !== paymentReference) {
            fail('This sale ID has already been committed with a different payment reference.', context.requestId);
          }
          if (existingAttributes.customerName && String(existingAttributes.customerName).trim() !== (input.customerName?.trim() || '')) {
            fail('This sale ID has already been committed for a different customer.', context.requestId);
          }
          if (existingAttributes.notes && String(existingAttributes.notes).trim() !== (input.notes?.trim() || '')) {
            fail('This sale ID has already been committed with different notes.', context.requestId);
          }
        }

        return {
          saleId: input.saleId,
          totalAmountKes: Number(existingAttributes.totalAmountKes ?? 0),
          totalCostKes: typeof existingAttributes.totalCostKes === 'number' ? existingAttributes.totalCostKes : undefined,
          grossProfitKes: typeof existingAttributes.grossProfitKes === 'number' ? existingAttributes.grossProfitKes : undefined,
          currency: 'KES',
          status: 'COMPLETED',
          idempotent: true,
          eventId: String(existingAttributes.eventId ?? eventId),
        };
      }

      const now = new Date().toISOString();
      const lines: Array<Record<string, unknown>> = [];
      const stockMovementIds: string[] = [];
      let totalAmountKes = 0;
      let totalCostKes = 0;
      let allCostsCaptured = true;

      /*
       * Every inventory read happens INSIDE the same Firestore
       * transaction that performs the stock decrement.
       *
       * This prevents two concurrent sales from both spending
       * the same stock balance.
       */
      const preparedItems: Array<{
        inventoryRecordId: string;
        quantity: number;
        inventoryPath: string;
        inventory: ExperienceEntityRecord;
        attributes: Record<string, unknown>;
        quantityOnHand: number;
        unitPrice: number;
        unitCostKes: number | null;
      }> = [];

      // Phase one: perform every transaction read and validate the complete cart
      // before issuing any writes. Firestore requires reads before writes.
      for (const [inventoryRecordId, quantity] of uniqueItems) {
        const inventoryPath = entityPath(tenantId, INVENTORY_CAPABILITY, inventoryRecordId);
        const rawInventory = await transaction.get(inventoryPath);
        if (!rawInventory) {
          fail(`Inventory item '${inventoryRecordId}' was not found.`, context.requestId);
        }
        const inventory = asRecord(rawInventory);
        if (inventory.branchId !== branchId) {
          fail(`Inventory item '${inventoryRecordId}' belongs to another branch.`, context.requestId);
        }

        const attributes = inventory.attributes ?? {};
        const rawQuantityOnHand = attributes.quantityOnHand;
        const quantityOnHand = rawQuantityOnHand === undefined || rawQuantityOnHand === null || rawQuantityOnHand === ''
          ? Number.NaN
          : Number(rawQuantityOnHand);
        const rawUnitPrice = attributes.unitPrice;
        const unitPrice = rawUnitPrice === undefined || rawUnitPrice === null || rawUnitPrice === ''
          ? Number.NaN
          : Number(rawUnitPrice);
        const unitCostValue = attributes.unitCostKes;
        const parsedUnitCost = unitCostValue === undefined || unitCostValue === null || unitCostValue === ''
          ? Number.NaN
          : Number(unitCostValue);
        const unitCostKes = Number.isFinite(parsedUnitCost) && parsedUnitCost >= 0
          ? parsedUnitCost
          : null;

        if (!Number.isSafeInteger(quantityOnHand) || quantityOnHand < 0) {
          fail(`Inventory item '${inventoryRecordId}' has invalid quantityOnHand.`, context.requestId);
        }
        if (!Number.isFinite(unitPrice) || unitPrice < 0) {
          fail(`Inventory item '${inventoryRecordId}' has invalid unitPrice.`, context.requestId);
        }
        const quantityReserved = Number(attributes.quantityReserved ?? 0);
        if (!Number.isSafeInteger(quantityReserved) || quantityReserved < 0 || quantityReserved > quantityOnHand) {
          fail(`Inventory item '${inventoryRecordId}' has invalid reserved quantity.`, context.requestId);
        }
        const availableQuantity = quantityOnHand - quantityReserved;
        if (availableQuantity < quantity) {
          fail(`Insufficient stock available for '${inventoryRecordId}': requested ${quantity}, available ${availableQuantity} (reserved ${quantityReserved}).`, context.requestId);
        }

        preparedItems.push({
          inventoryRecordId,
          quantity,
          inventoryPath,
          inventory,
          attributes,
          quantityOnHand,
          unitPrice,
          unitCostKes,
        });
      }

      let activeCashShift: Record<string, unknown> | null = null;
      const activeCashShiftPath = `/tenants/${tenantId}/cashier_shift_sessions/${branchId}_${context.principal.id}`;
      if (context.tenantContext?.blueprintId === 'retail_v1' && paymentMethod === 'CASH' && paymentStatus === 'PAID') {
        const shift = await transaction.get<Record<string, unknown>>(activeCashShiftPath);
        if (!shift || shift.status !== 'OPEN') {
          fail('Open a cashier till shift before accepting a cash payment.', context.requestId);
        }
        activeCashShift = shift;
      }

      // Phase two: all reads are complete; now write stock, immutable movements,
      // the sale, cashier shift totals and the outbox event atomically.
      for (const prepared of preparedItems) {
        const {
          inventoryRecordId,
          quantity,
          inventoryPath,
          inventory,
          attributes,
          quantityOnHand,
          unitPrice,
          unitCostKes,
        } = prepared;

        const lineTotal = quantity * unitPrice;
        totalAmountKes += lineTotal;
        const lineCostKes = unitCostKes === null ? null : quantity * unitCostKes;
        const lineGrossProfitKes = lineCostKes === null ? null : lineTotal - lineCostKes;
        if (lineCostKes === null) {
          allCostsCaptured = false;
        } else {
          totalCostKes += lineCostKes;
        }

        lines.push({
          inventoryRecordId,
          skuCode: attributes.skuCode ?? inventory.primaryIdentifier,
          itemName: attributes.itemName ?? inventory.secondaryIdentifier ?? inventory.primaryIdentifier,
          quantity,
          unitPriceKes: unitPrice,
          unitCostKes,
          lineCostKes,
          lineTotalKes: lineTotal,
          grossProfitKes: lineGrossProfitKes,
        });

        const updatedInventory: ExperienceEntityRecord = {
          ...inventory,
          updatedAt: now,
          attributes: {
            ...attributes,
            quantityOnHand: quantityOnHand - quantity,
          },
        };
        await transaction.set(inventoryPath, updatedInventory);

        const movementId = `sale_${input.saleId}_${inventoryRecordId}`;
        const movementPath = entityPath(tenantId, 'stock_movements', movementId);
        const movementRecord: ExperienceEntityRecord = {
          id: movementId,
          entityType: 'stock_movements',
          primaryIdentifier: movementId,
          secondaryIdentifier: input.saleId,
          status: 'POSTED',
          branchId,
          attributes: {
            movementType: 'ISSUE',
            inventoryRecordId,
            sourceBranchId: branchId,
            destinationBranchId: null,
            destinationInventoryRecordId: null,
            quantity,
            sourceBalanceBefore: quantityOnHand,
            sourceBalanceAfter: quantityOnHand - quantity,
            destinationBalanceAfter: null,
            reason: 'Sale completed',
            reference: input.saleId,
            adjustmentDirection: null,
            postedBy: context.principal.id,
            postedAt: now,
          },
          createdAt: now,
          updatedAt: now,
        };
        await transaction.set(movementPath, movementRecord);
        stockMovementIds.push(movementId);
      }

      if (activeCashShift) {
        await transaction.set(activeCashShiftPath, {
          ...activeCashShift,
          cashSalesKes: Math.round((Number(activeCashShift.cashSalesKes || 0) + totalAmountKes + Number.EPSILON) * 100) / 100,
          cashTransactions: Number(activeCashShift.cashTransactions || 0) + 1,
          updatedAt: now,
        });
      }

      const saleRecord: ExperienceEntityRecord = {
        id: input.saleId,
        entityType: 'sale',
        primaryIdentifier: input.saleId,
        secondaryIdentifier: input.customerName,
        status: 'COMPLETED',
        branchId,
        attributes: {
          items: lines,
          requestFingerprint,
          totalAmountKes,
          totalCostKes: allCostsCaptured ? totalCostKes : null,
          grossProfitKes: allCostsCaptured ? totalAmountKes - totalCostKes : null,
          currency: 'KES',
          paymentStatus,
          paymentMethod,
          paymentReference: paymentReference ?? null,
          cashierId: context.principal.id,
          stockMovementIds,
          customerName: input.customerName ?? null,
          notes: input.notes ?? null,
          completedAt: now,
        },
        createdAt: now,
        updatedAt: now,
      };

      /*
       * Sale record + stock changes + outbox record are committed
       * as one Firestore transaction.
       */
      await transaction.set(
        salePath,
        saleRecord,
      );

      await outboxEngine.enqueueEvent(
        tenantId,
        {
          eventId,
          eventType: 'pos.sale.completed',
          eventVersion: 'v1',
          occurredAt: now,
          tenantId,
          branchId,
          principalId: context.principal.id,
          correlationId: context.correlationId,
          causationId: context.requestId,
          source: 'SaleTransactionService',
          payload: {
            saleId: input.saleId,
            branchId,
            items: lines,
            requestFingerprint,
            totalAmountKes,
            totalCostKes: allCostsCaptured ? totalCostKes : null,
            grossProfitKes: allCostsCaptured ? totalAmountKes - totalCostKes : null,
            currency: 'KES',
            paymentStatus,
            paymentMethod,
            paymentReference: paymentReference ?? null,
            cashierId: context.principal.id,
            stockMovementIds,
            completedAt: now,
          },
          metadata: {
            requestId: context.requestId,
            command: 'EXECUTE_SALE',
          },
        },
        transaction,
        context.principal.id,
      );

      return {
        saleId: input.saleId,
        totalAmountKes,
        totalCostKes: allCostsCaptured ? totalCostKes : undefined,
        grossProfitKes: allCostsCaptured ? totalAmountKes - totalCostKes : undefined,
        currency: 'KES',
        status: 'COMPLETED',
        idempotent: false,
        eventId,
      };
    });
  }
}

export const saleTransactionService =
  new SaleTransactionService();
