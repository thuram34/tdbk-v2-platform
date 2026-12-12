import type { SecurityContext } from '../../kernel/types';
import type { ExperienceEntityRecord } from '../../experience/types';
import { KernelError } from '../../kernel/errors/kernelErrors';
import { firestoreClient } from '../../persistence/firestore/firestoreClient';
import { outboxEngine } from '../../orchestration/outbox/outboxEngine';
import { rbacEngine } from '../../kernel/authorization/rbacEngine';
import { dbkCapabilityManager } from '../../capability/dbkCapabilityManager';

export type RetailFulfilmentType = 'PICKUP' | 'DELIVERY';
export type RetailOrderStatus = 'PLACED' | 'ACCEPTED' | 'PICKING' | 'PACKED' | 'READY' | 'DISPATCHED' | 'COMPLETED' | 'CANCELLED';

export interface RetailOrderItemInput {
  inventoryRecordId: string;
  quantity: number;
}

export interface CreateRetailOrderInput {
  orderId: string;
  items: RetailOrderItemInput[];
  customerName: string;
  customerPhone: string;
  fulfilmentType: RetailFulfilmentType;
  deliveryAddress?: string;
  deliveryInstructions?: string;
  notes?: string;
  reservationMinutes?: number;
}

export interface RetailOrderResult {
  orderId: string;
  status: RetailOrderStatus;
  totalAmountKes: number;
  currency: 'KES';
  reservationExpiresAt: string;
  idempotent: boolean;
}

const SALES_CAPABILITY = 'sales_counter';
const ORDER_ENTITY = 'retail_orders';
const RESERVATION_ENTITY = 'stock_reservations';
const MOVEMENT_ENTITY = 'stock_movements';

function path(tenantId: string, entityType: string, recordId: string): string {
  return `/tenants/${tenantId}/entities/${entityType}/records/${recordId}`;
}

function fail(message: string, requestId: string, statusCode = 400): never {
  throw new KernelError(statusCode === 409 ? 'CONFLICT' : 'VALIDATION_ERROR', message, statusCode, requestId);
}

function asRecord(value: unknown): ExperienceEntityRecord {
  if (!value || typeof value !== 'object') throw new Error('Expected an ExperienceEntityRecord');
  return value as ExperienceEntityRecord;
}

function validateOrderInput(input: CreateRetailOrderInput, requestId: string): void {
  if (!input?.orderId || !/^[A-Za-z0-9_-]{3,120}$/.test(input.orderId)) fail('orderId must be 3-120 valid identifier characters.', requestId);
  if (!Array.isArray(input.items) || input.items.length === 0 || input.items.length > 100) fail('An order must contain between 1 and 100 product lines.', requestId);
  if (typeof input.customerName !== 'string' || !input.customerName.trim() || input.customerName.trim().length > 120) fail('Customer name is required and must not exceed 120 characters.', requestId);
  if (typeof input.customerPhone !== 'string' || !/^\+?[0-9][0-9\s-]{7,18}$/.test(input.customerPhone.trim())) fail('A valid customer phone number is required.', requestId);
  if (!['PICKUP', 'DELIVERY'].includes(input.fulfilmentType)) fail('Fulfilment type must be PICKUP or DELIVERY.', requestId);
  if (input.fulfilmentType === 'DELIVERY' && (typeof input.deliveryAddress !== 'string' || !input.deliveryAddress.trim() || input.deliveryAddress.trim().length > 500)) fail('A delivery address is required for delivery orders.', requestId);
  if (input.deliveryInstructions && input.deliveryInstructions.length > 500) fail('Delivery instructions must not exceed 500 characters.', requestId);
  if (input.notes && input.notes.length > 500) fail('Order notes must not exceed 500 characters.', requestId);
  if (input.reservationMinutes !== undefined && (!Number.isInteger(input.reservationMinutes) || input.reservationMinutes < 5 || input.reservationMinutes > 60)) fail('Reservation duration must be between 5 and 60 minutes.', requestId);
  for (const item of input.items) {
    if (!item?.inventoryRecordId || !/^[A-Za-z0-9_-]{1,120}$/.test(item.inventoryRecordId)) fail('Every order line requires a valid inventory record ID.', requestId);
    if (!Number.isSafeInteger(item.quantity) || item.quantity <= 0) fail('Order quantities must be positive whole numbers.', requestId);
  }
}

function fingerprint(input: CreateRetailOrderInput): string {
  const items = new Map<string, number>();
  for (const item of input.items) items.set(item.inventoryRecordId, (items.get(item.inventoryRecordId) ?? 0) + item.quantity);
  return JSON.stringify({
    items: [...items].sort(([a], [b]) => a.localeCompare(b)),
    customerName: input.customerName.trim(),
    customerPhone: input.customerPhone.trim(),
    fulfilmentType: input.fulfilmentType,
    deliveryAddress: input.deliveryAddress?.trim() ?? null,
    deliveryInstructions: input.deliveryInstructions?.trim() ?? null,
    notes: input.notes?.trim() ?? null,
  });
}

function assertBranchContext(context: SecurityContext, dbkId: string): { tenantId: string; branchId: string } {
  const tenantId = context.tenantContext?.tenantId ?? dbkId;
  const branchId = context.branchContext?.branchId;
  if (!branchId) fail('An active branch is required to place or process a supermarket order.', context.requestId);
  if (tenantId !== dbkId || context.principal.tenantId !== tenantId) {
    throw new KernelError('TENANT_ISOLATION_ERROR', 'Order tenant does not match the authenticated business.', 403, context.requestId);
  }
  return { tenantId, branchId };
}

async function authorize(context: SecurityContext, tenantId: string, branchId: string, action: string): Promise<void> {
  const result = await rbacEngine.authorizeAsync(context.principal, 'execute', 'sales:transaction', {
    tenantId, branchId, requiredPermission: 'execute:sales', requestId: context.requestId,
  });
  if (!result.allowed) throw new KernelError('AUTHORIZATION_ERROR', result.reason, 403, context.requestId);
  await dbkCapabilityManager.assertCapabilityOperational(context, tenantId, SALES_CAPABILITY, action);
}

export class RetailOrderService {
  async createOnlineOrder(context: SecurityContext, dbkId: string, input: CreateRetailOrderInput, publicSubmission = false): Promise<RetailOrderResult> {
    const { tenantId, branchId } = assertBranchContext(context, dbkId);
    validateOrderInput(input, context.requestId);
    if (publicSubmission && !context.principal.roles.includes('PUBLIC_SHOPPER')) {
      throw new KernelError('AUTHORIZATION_ERROR', 'Public order submission requires a public shopper context.', 403, context.requestId);
    }
    await authorize(context, tenantId, branchId, 'CREATE_ONLINE_ORDER');
    if (!publicSubmission) await this.expireStaleOrders(context, dbkId);

    const quantities = new Map<string, number>();
    for (const item of input.items) quantities.set(item.inventoryRecordId, (quantities.get(item.inventoryRecordId) ?? 0) + item.quantity);
    const requestFingerprint = fingerprint(input);
    const orderPath = path(tenantId, ORDER_ENTITY, input.orderId);
    const now = new Date();
    const createdAt = now.toISOString();
    const reservationExpiresAt = new Date(now.getTime() + (input.reservationMinutes ?? 15) * 60_000).toISOString();

    return firestoreClient.runTransaction(async (transaction) => {
      const existing = await transaction.get(orderPath);
      if (existing) {
        const record = asRecord(existing);
        if (record.attributes?.requestFingerprint !== requestFingerprint) fail('This order ID has already been used for different order details.', context.requestId, 409);
        return {
          orderId: input.orderId,
          status: record.status as RetailOrderStatus,
          totalAmountKes: Number(record.attributes?.totalAmountKes ?? 0),
          currency: 'KES',
          reservationExpiresAt: String(record.attributes?.reservationExpiresAt ?? reservationExpiresAt),
          idempotent: true,
        };
      }

      const prepared: Array<{ id: string; record: ExperienceEntityRecord; quantity: number; reserved: number; unitPrice: number; lineTotal: number }> = [];
      for (const [inventoryRecordId, quantity] of quantities) {
        const raw = await transaction.get(path(tenantId, 'stock_control', inventoryRecordId));
        if (!raw) throw new KernelError('NOT_FOUND', `Product '${inventoryRecordId}' was not found.`, 404, context.requestId);
        const record = asRecord(raw);
        if (record.branchId !== branchId || record.status !== 'ACTIVE') throw new KernelError('AUTHORIZATION_ERROR', 'A selected product is not active in this branch.', 403, context.requestId);
        const attributes = record.attributes ?? {};
        if (publicSubmission && (attributes.publicVisible === false || attributes.onlineVisible === false)) {
          throw new KernelError('NOT_FOUND', 'One of the selected products is not available for online ordering.', 404, context.requestId);
        }
        const onHand = Number(attributes.quantityOnHand);
        const reserved = Number(attributes.quantityReserved ?? 0);
        const unitPrice = Number(attributes.unitPrice);
        if (!Number.isSafeInteger(onHand) || onHand < 0 || !Number.isSafeInteger(reserved) || reserved < 0 || reserved > onHand) fail(`Product '${inventoryRecordId}' has an invalid stock balance.`, context.requestId);
        if (!Number.isFinite(unitPrice) || unitPrice < 0) fail(`Product '${inventoryRecordId}' has an invalid selling price.`, context.requestId);
        if (onHand - reserved < quantity) fail(`Insufficient available stock for '${inventoryRecordId}'. Requested ${quantity}, available ${onHand - reserved}.`, context.requestId, 409);
        prepared.push({ id: inventoryRecordId, record, quantity, reserved, unitPrice, lineTotal: quantity * unitPrice });
      }

      const totalAmountKes = prepared.reduce((sum, item) => sum + item.lineTotal, 0);
      if (!Number.isSafeInteger(Math.round(totalAmountKes * 100)) || !Number.isFinite(totalAmountKes)) fail('Order total is outside the supported amount range.', context.requestId);
      const lines = prepared.map((item) => ({
        inventoryRecordId: item.id,
        skuCode: item.record.attributes?.skuCode ?? item.record.primaryIdentifier,
        itemName: item.record.attributes?.itemName ?? item.record.secondaryIdentifier,
        quantity: item.quantity,
        unitPriceKes: item.unitPrice,
        lineTotalKes: item.lineTotal,
      }));

      for (const item of prepared) {
        const reservationId = `${input.orderId}_${item.id}`;
        const reservationPath = path(tenantId, RESERVATION_ENTITY, reservationId);
        const priorReservation = await transaction.get(reservationPath);
        if (priorReservation) fail('A reservation already exists for this order line.', context.requestId, 409);
        await transaction.set(path(tenantId, 'stock_control', item.id), {
          ...item.record,
          updatedAt: createdAt,
          attributes: { ...item.record.attributes, quantityReserved: item.reserved + item.quantity },
        });
        await transaction.set(reservationPath, {
          id: reservationId, entityType: RESERVATION_ENTITY, primaryIdentifier: reservationId,
          secondaryIdentifier: input.orderId, status: 'ACTIVE', branchId,
          attributes: {
            orderId: input.orderId, inventoryRecordId: item.id, quantity: item.quantity,
            status: 'ACTIVE', expiresAt: reservationExpiresAt, createdAt,
          },
          createdAt, updatedAt: createdAt,
        });
      }

      await transaction.set(orderPath, {
        id: input.orderId, entityType: ORDER_ENTITY, primaryIdentifier: input.orderId,
        secondaryIdentifier: input.customerName.trim(), status: 'PLACED', branchId,
        attributes: {
          channel: 'ONLINE', customerName: input.customerName.trim(), customerPhone: input.customerPhone.trim(),
          fulfilmentType: input.fulfilmentType, deliveryAddress: input.deliveryAddress?.trim() ?? null,
          deliveryInstructions: input.deliveryInstructions?.trim() ?? null, notes: input.notes?.trim() ?? null,
          items: lines, totalAmountKes, currency: 'KES', paymentStatus: 'PENDING',
          paymentMethod: 'CASH', fulfilmentStatus: 'PLACED', reservationExpiresAt,
          requestFingerprint, reservationIds: prepared.map((item) => `${input.orderId}_${item.id}`),
          createdAt, updatedAt: createdAt,
        },
        createdAt, updatedAt: createdAt,
      });

      await outboxEngine.enqueueEvent(tenantId, {
        eventId: `retail-order-${input.orderId}`, eventType: 'retail.order.placed', eventVersion: 'v1',
        occurredAt: createdAt, tenantId, branchId, principalId: context.principal.id,
        correlationId: context.correlationId, causationId: context.requestId,
        source: 'RetailOrderService',
        payload: { orderId: input.orderId, totalAmountKes, itemCount: lines.length, fulfilmentType: input.fulfilmentType },
        metadata: { requestId: context.requestId, command: 'CREATE_ONLINE_ORDER' },
      }, transaction, context.principal.id);

      return { orderId: input.orderId, status: 'PLACED', totalAmountKes, currency: 'KES', reservationExpiresAt, idempotent: false };
    });
  }

  async expireStaleOrders(context: SecurityContext, dbkId: string): Promise<number> {
    const { tenantId, branchId } = assertBranchContext(context, dbkId);
    await authorize(context, tenantId, branchId, 'EXPIRE_ONLINE_ORDER_RESERVATIONS');
    const orders = await firestoreClient.listCollection<ExperienceEntityRecord>(`/tenants/${tenantId}/entities/${ORDER_ENTITY}/records`);
    const now = Date.now();
    let expired = 0;
    for (const order of orders) {
      if (order.branchId !== branchId || order.status !== 'PLACED') continue;
      const expiresAt = Date.parse(String(order.attributes?.reservationExpiresAt || ''));
      if (!Number.isFinite(expiresAt) || expiresAt > now) continue;
      await this.transitionOrder(context, dbkId, order.id, 'CANCELLED');
      expired++;
    }
    return expired;
  }

  async recordCashPayment(context: SecurityContext, dbkId: string, orderId: string): Promise<{ orderId: string; paymentStatus: 'PAID'; idempotent: boolean }> {
    const { tenantId, branchId } = assertBranchContext(context, dbkId);
    if (!/^[A-Za-z0-9_-]{3,120}$/.test(orderId)) fail('Invalid order ID.', context.requestId);
    await authorize(context, tenantId, branchId, 'RECORD_ORDER_CASH_PAYMENT');
    const orderPath = path(tenantId, ORDER_ENTITY, orderId);
    return firestoreClient.runTransaction(async (transaction) => {
      const raw = await transaction.get(orderPath);
      if (!raw) throw new KernelError('NOT_FOUND', 'Order was not found.', 404, context.requestId);
      const order = asRecord(raw);
      if (order.branchId !== branchId) throw new KernelError('AUTHORIZATION_ERROR', 'Order belongs to another branch.', 403, context.requestId);
      const attributes = order.attributes ?? {};
      if (attributes.paymentMethod !== 'CASH') fail('Only cash-on-collection or cash-on-delivery orders can be recorded through this action.', context.requestId, 409);
      if (attributes.paymentStatus === 'PAID') return { orderId, paymentStatus: 'PAID', idempotent: true };
      if (order.status === 'CANCELLED' || order.status === 'COMPLETED') fail('Payment cannot be recorded for a cancelled or completed order.', context.requestId, 409);
      const now = new Date().toISOString();
      await transaction.set(orderPath, {
        ...order, updatedAt: now,
        attributes: { ...attributes, paymentStatus: 'PAID', paymentReceivedAt: now, paymentReceivedBy: context.principal.id, updatedAt: now },
      });
      await outboxEngine.enqueueEvent(tenantId, {
        eventId: `retail-order-${orderId}-cash-paid`, eventType: 'retail.order.payment_received', eventVersion: 'v1',
        occurredAt: now, tenantId, branchId, principalId: context.principal.id,
        correlationId: context.correlationId, causationId: context.requestId,
        source: 'RetailOrderService', payload: { orderId, paymentMethod: 'CASH', paymentStatus: 'PAID' },
        metadata: { requestId: context.requestId, command: 'RECORD_ORDER_CASH_PAYMENT' },
      }, transaction, context.principal.id);
      return { orderId, paymentStatus: 'PAID', idempotent: false };
    });
  }

  async transitionOrder(context: SecurityContext, dbkId: string, orderId: string, nextStatus: RetailOrderStatus): Promise<{ orderId: string; status: RetailOrderStatus; idempotent: boolean }> {
    const { tenantId, branchId } = assertBranchContext(context, dbkId);
    if (!/^[A-Za-z0-9_-]{3,120}$/.test(orderId)) fail('Invalid order ID.', context.requestId);
    await authorize(context, tenantId, branchId, 'PROCESS_ONLINE_ORDER');
    const orderPath = path(tenantId, ORDER_ENTITY, orderId);
    const allowed: Record<RetailOrderStatus, RetailOrderStatus[]> = {
      PLACED: ['ACCEPTED', 'CANCELLED'], ACCEPTED: ['PICKING', 'CANCELLED'],
      PICKING: ['PACKED', 'CANCELLED'], PACKED: ['READY'], READY: ['DISPATCHED', 'COMPLETED'],
      DISPATCHED: ['COMPLETED'], COMPLETED: [], CANCELLED: [],
    };
    if (!Object.keys(allowed).includes(nextStatus)) fail('Unsupported order status.', context.requestId);

    return firestoreClient.runTransaction(async (transaction) => {
      const rawOrder = await transaction.get(orderPath);
      if (!rawOrder) throw new KernelError('NOT_FOUND', 'Order was not found.', 404, context.requestId);
      const order = asRecord(rawOrder);
      if (order.branchId !== branchId) throw new KernelError('AUTHORIZATION_ERROR', 'Order belongs to another branch.', 403, context.requestId);
      const attributes = order.attributes ?? {};
      const current = order.status as RetailOrderStatus;
      if (current === nextStatus) return { orderId, status: current, idempotent: true };
      if (!allowed[current]?.includes(nextStatus)) fail(`Order cannot move from ${current} to ${nextStatus}.`, context.requestId, 409);
      const reservationExpiresAt = Date.parse(String(attributes.reservationExpiresAt || ''));
      if (current === 'PLACED' && nextStatus === 'ACCEPTED' && Number.isFinite(reservationExpiresAt) && reservationExpiresAt <= Date.now()) {
        fail('This order reservation has expired. Refresh the order queue so the reserved stock can be released.', context.requestId, 409);
      }
      if (nextStatus === 'COMPLETED' && attributes.paymentStatus !== 'PAID') {
        fail('Order cannot be completed until payment has been received and recorded.', context.requestId, 409);
      }
      if (nextStatus === 'COMPLETED' && current === 'READY' && attributes.fulfilmentType !== 'PICKUP') {
        fail('Only pickup orders can be completed directly from ready status.', context.requestId, 409);
      }
      if (nextStatus === 'DISPATCHED' && attributes.fulfilmentType !== 'DELIVERY') {
        fail('Pickup orders must be completed at collection, not dispatched.', context.requestId, 409);
      }
      const reservationIds = Array.isArray(attributes.reservationIds) ? attributes.reservationIds.map(String) : [];
      const prepared: Array<{ reservationId: string; reservation: ExperienceEntityRecord; inventoryPath: string; inventory: ExperienceEntityRecord }> = [];
      const consumeReservation = nextStatus === 'DISPATCHED' || (nextStatus === 'COMPLETED' && current === 'READY');
      if (nextStatus === 'CANCELLED' || consumeReservation) {
        for (const reservationId of reservationIds) {
          const rawReservation = await transaction.get(path(tenantId, RESERVATION_ENTITY, reservationId));
          if (!rawReservation) throw new KernelError('CONFLICT', `Reservation '${reservationId}' is missing.`, 409, context.requestId);
          const reservation = asRecord(rawReservation);
          const reservationAttributes = reservation.attributes ?? {};
          if (reservation.status !== 'ACTIVE' || reservationAttributes.status !== 'ACTIVE') fail('An order reservation is no longer active.', context.requestId, 409);
          const inventoryRecordId = String(reservationAttributes.inventoryRecordId ?? '');
          const inventoryPath = path(tenantId, 'stock_control', inventoryRecordId);
          const rawInventory = await transaction.get(inventoryPath);
          if (!rawInventory) throw new KernelError('NOT_FOUND', 'Reserved product was not found.', 404, context.requestId);
          const inventory = asRecord(rawInventory);
          if (inventory.branchId !== branchId) throw new KernelError('AUTHORIZATION_ERROR', 'Reserved product belongs to another branch.', 403, context.requestId);
          prepared.push({ reservationId, reservation, inventoryPath, inventory });
        }
      }

      const now = new Date().toISOString();
      if (nextStatus === 'CANCELLED' || consumeReservation) {
        for (const item of prepared) {
          const reservationAttributes = item.reservation.attributes ?? {};
          const inventoryAttributes = item.inventory.attributes ?? {};
          const quantity = Number(reservationAttributes.quantity);
          const onHand = Number(inventoryAttributes.quantityOnHand);
          const reserved = Number(inventoryAttributes.quantityReserved ?? 0);
          if (!Number.isSafeInteger(quantity) || quantity <= 0 || !Number.isSafeInteger(onHand) || !Number.isSafeInteger(reserved) || reserved < quantity) fail('Reserved stock balance is inconsistent; manual reconciliation is required.', context.requestId, 409);
          const consume = consumeReservation;
          if (consume && onHand < quantity) fail('On-hand stock is below the reserved quantity; dispatch is blocked.', context.requestId, 409);
          await transaction.set(item.inventoryPath, {
            ...item.inventory, updatedAt: now,
            attributes: { ...inventoryAttributes, quantityOnHand: consume ? onHand - quantity : onHand, quantityReserved: reserved - quantity },
          });
          await transaction.set(path(tenantId, RESERVATION_ENTITY, item.reservationId), {
            ...item.reservation, status: consume ? 'CONSUMED' : 'RELEASED', updatedAt: now,
            attributes: { ...reservationAttributes, status: consume ? 'CONSUMED' : 'RELEASED', resolvedAt: now, resolvedBy: context.principal.id },
          });
          if (consume) {
            const movementId = `order_${orderId}_${String(reservationAttributes.inventoryRecordId)}`;
            await transaction.set(path(tenantId, MOVEMENT_ENTITY, movementId), {
              id: movementId, entityType: MOVEMENT_ENTITY, primaryIdentifier: movementId,
              secondaryIdentifier: orderId, status: 'POSTED', branchId,
              attributes: {
                movementType: 'ISSUE', inventoryRecordId: reservationAttributes.inventoryRecordId,
                sourceBranchId: branchId, quantity, sourceBalanceBefore: onHand,
                sourceBalanceAfter: onHand - quantity, reason: 'Online order dispatch',
                reference: orderId, postedBy: context.principal.id, postedAt: now,
              },
              createdAt: now, updatedAt: now,
            });
          }
        }
      }

      await transaction.set(orderPath, {
        ...order, status: nextStatus, updatedAt: now,
        attributes: { ...attributes, fulfilmentStatus: nextStatus, updatedAt: now, ...(nextStatus === 'ACCEPTED' ? { reservationExpiresAt: null } : {}), ...(nextStatus === 'CANCELLED' ? { cancelledAt: now } : {}), ...(nextStatus === 'DISPATCHED' ? { dispatchedAt: now } : {}) },
      });
      await outboxEngine.enqueueEvent(tenantId, {
        eventId: `retail-order-${orderId}-${nextStatus.toLowerCase()}`,
        eventType: 'retail.order.status_changed', eventVersion: 'v1', occurredAt: now,
        tenantId, branchId, principalId: context.principal.id, correlationId: context.correlationId,
        causationId: context.requestId, source: 'RetailOrderService',
        payload: { orderId, previousStatus: current, status: nextStatus },
        metadata: { requestId: context.requestId, command: 'TRANSITION_ONLINE_ORDER' },
      }, transaction, context.principal.id);
      return { orderId, status: nextStatus, idempotent: false };
    });
  }
}

export const retailOrderService = new RetailOrderService();
