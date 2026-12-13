import { randomUUID } from 'crypto';
import type { SecurityContext } from '../../kernel/types';
import type { ExperienceEntityRecord } from '../../experience/types';
import { KernelError } from '../../kernel/errors/kernelErrors';
import { rbacEngine } from '../../kernel/authorization/rbacEngine';
import { firestoreClient } from '../../persistence/firestore/firestoreClient';

interface ActiveShift {
  id: string;
  tenantId: string;
  branchId: string;
  cashierId: string;
  shiftId: string;
  status: 'OPEN' | 'CLOSED';
  openingFloatKes: number;
  cashSalesKes: number;
  cashExpensesKes: number;
  cashExpenseTransactions: number;
  cashTransactions: number;
  cashDropsKes: number;
  openedAt: string;
  updatedAt: string;
  closedAt?: string;
}

function fail(message: string, requestId: string): never {
  throw new KernelError('VALIDATION_ERROR', message, 400, requestId);
}

function parseKes(value: unknown, label: string, requestId: string): number {
  const amount = Number(value);
  if (!Number.isFinite(amount) || amount < 0 || amount > 100_000_000) {
    fail(`${label} must be a valid amount between KES 0 and KES 100,000,000.`, requestId);
  }
  return Math.round((amount + Number.EPSILON) * 100) / 100;
}

export class CashierShiftService {
  private context(context: SecurityContext, dbkId: string) {
    const tenantId = context.tenantContext?.tenantId ?? context.principal.tenantId;
    const branchId = context.branchContext?.branchId;
    if (context.tenantContext?.blueprintId !== 'retail_v1') {
      throw new KernelError('AUTHORIZATION_ERROR', 'Till shifts are available only to retail businesses.', 403, context.requestId);
    }
    if (!tenantId || tenantId !== dbkId) {
      throw new KernelError('AUTHORIZATION_ERROR', 'The active business does not match this till.', 403, context.requestId);
    }
    if (!branchId) fail('An active branch is required for till operations.', context.requestId);
    return { tenantId, branchId };
  }

  private activePath(tenantId: string, branchId: string, cashierId: string) {
    return `/tenants/${tenantId}/cashier_shift_sessions/${branchId}_${cashierId}`;
  }

  private shiftPath(tenantId: string, shiftId: string) {
    return `/tenants/${tenantId}/entities/cashier_shifts/records/${shiftId}`;
  }

  private async authorize(context: SecurityContext, tenantId: string, branchId: string) {
    const result = await rbacEngine.authorizeAsync(context.principal, 'manage', 'finance:till', {
      tenantId,
      branchId,
      requiredPermission: 'execute:sales',
      requestId: context.requestId,
    });
    if (!result.allowed) {
      throw new KernelError('AUTHORIZATION_ERROR', result.reason, 403, context.requestId);
    }
  }

  async getActiveShift(context: SecurityContext, dbkId: string) {
    const { tenantId, branchId } = this.context(context, dbkId);
    await this.authorize(context, tenantId, branchId);
    const active = await firestoreClient.get<ActiveShift>(this.activePath(tenantId, branchId, context.principal.id));
    return active?.status === 'OPEN' ? active : null;
  }

  async openShift(context: SecurityContext, dbkId: string, openingFloatInput: unknown) {
    const { tenantId, branchId } = this.context(context, dbkId);
    await this.authorize(context, tenantId, branchId);
    const openingFloatKes = parseKes(openingFloatInput, 'Opening float', context.requestId);
    const now = new Date().toISOString();
    const shiftId = `shift_${randomUUID().replace(/-/g, '')}`;
    const activePath = this.activePath(tenantId, branchId, context.principal.id);
    const shiftPath = this.shiftPath(tenantId, shiftId);

    return firestoreClient.runTransaction(async (transaction) => {
      const existing = await transaction.get<ActiveShift>(activePath);
      if (existing?.status === 'OPEN') {
        throw new KernelError('CONFLICT', 'This cashier already has an open shift. Close it before opening another.', 409, context.requestId);
      }
      const active: ActiveShift = {
        id: shiftId,
        tenantId,
        branchId,
        cashierId: context.principal.id,
        shiftId,
        status: 'OPEN',
        openingFloatKes,
        cashSalesKes: 0,
        cashExpensesKes: 0,
        cashExpenseTransactions: 0,
        cashTransactions: 0,
        cashDropsKes: 0,
        openedAt: now,
        updatedAt: now,
      };
      const record: ExperienceEntityRecord = {
        id: shiftId,
        entityType: 'cashier_shifts',
        primaryIdentifier: shiftId,
        secondaryIdentifier: context.principal.id,
        status: 'OPEN',
        branchId,
        attributes: { ...active, openedBy: context.principal.id },
        createdAt: now,
        updatedAt: now,
      };
      await transaction.set(activePath, active);
      await transaction.set(shiftPath, record);
      return active;
    });
  }

  async closeShift(
    context: SecurityContext,
    dbkId: string,
    input: { declaredCashKes?: unknown; cashDropKes?: unknown; note?: unknown },
  ) {
    const { tenantId, branchId } = this.context(context, dbkId);
    await this.authorize(context, tenantId, branchId);
    const declaredCashKes = parseKes(input.declaredCashKes, 'Counted cash', context.requestId);
    const cashDropKes = parseKes(input.cashDropKes ?? 0, 'Cash drop', context.requestId);
    const note = typeof input.note === 'string' ? input.note.trim().slice(0, 500) : '';
    const now = new Date().toISOString();
    const activePath = this.activePath(tenantId, branchId, context.principal.id);

    return firestoreClient.runTransaction(async (transaction) => {
      const active = await transaction.get<ActiveShift>(activePath);
      if (!active) {
        throw new KernelError('CONFLICT', 'There is no open till shift to close.', 409, context.requestId);
      }
      if (active.status === 'CLOSED') {
        const closedRecord = await transaction.get<ExperienceEntityRecord>(this.shiftPath(tenantId, active.shiftId));
        if (!closedRecord) throw new KernelError('NOT_FOUND', 'The closed till shift record could not be found.', 404, context.requestId);
        const attrs = closedRecord.attributes || {};
        const sameClose = Number(attrs.declaredCashKes) === declaredCashKes
          && Number(attrs.cashDropsKes) === cashDropKes
          && String(attrs.closeNote || '') === note;
        if (!sameClose) {
          throw new KernelError('CONFLICT', 'This till shift has already been closed with different reconciliation details.', 409, context.requestId);
        }
        return {
          ...active,
          cashDropKes,
          declaredCashKes,
          expectedCashKes: Number(attrs.expectedCashKes || 0),
          varianceKes: Number(attrs.varianceKes || 0),
          closeNote: note || null,
          idempotent: true,
        };
      }
      if (active.status !== 'OPEN') {
        throw new KernelError('CONFLICT', 'There is no open till shift to close.', 409, context.requestId);
      }
      const cashAvailable = active.openingFloatKes + active.cashSalesKes - Number(active.cashExpensesKes || 0);
      if (cashDropKes > cashAvailable) {
        fail('Cash drop cannot exceed the cash available in this till.', context.requestId);
      }
      const expectedCashKes = Math.round((active.openingFloatKes + active.cashSalesKes - Number(active.cashExpensesKes || 0) - cashDropKes + Number.EPSILON) * 100) / 100;
      const varianceKes = Math.round((declaredCashKes - expectedCashKes + Number.EPSILON) * 100) / 100;
      const closed: ActiveShift = {
        ...active,
        status: 'CLOSED',
        cashDropsKes: cashDropKes,
        closedAt: now,
        updatedAt: now,
      };
      const recordPath = this.shiftPath(tenantId, active.shiftId);
      const record = await transaction.get<ExperienceEntityRecord>(recordPath);
      if (!record) throw new KernelError('NOT_FOUND', 'The till shift record could not be found.', 404, context.requestId);
      const updatedRecord: ExperienceEntityRecord = {
        ...record,
        status: 'CLOSED',
        attributes: {
          ...record.attributes,
          ...closed,
          declaredCashKes,
          expectedCashKes,
          varianceKes,
          closeNote: note || null,
          closedBy: context.principal.id,
        },
        updatedAt: now,
      };
      await transaction.set(activePath, closed);
      await transaction.set(recordPath, updatedRecord);
      return { ...closed, cashDropKes, declaredCashKes, expectedCashKes, varianceKes, closeNote: note || null, idempotent: false };
    });
  }
}

export const cashierShiftService = new CashierShiftService();
