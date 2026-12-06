import type { SecurityContext } from '../../kernel/types';
import { KernelError } from '../../kernel/errors/kernelErrors';
import { firestoreClient } from '../../persistence/firestore/firestoreClient';
import { rbacEngine } from '../../kernel/authorization/rbacEngine';
import { dbkCapabilityManager } from '../../capability/dbkCapabilityManager';

export interface OpenCashierShiftInput {
  shiftId: string;
  openingFloatKes: number;
}

export interface CloseCashierShiftInput {
  shiftId: string;
  closingCashKes: number;
  notes?: string;
}

export interface CashierShiftResult {
  shiftId: string;
  status: 'OPEN' | 'CLOSED';
  openingFloatKes: number;
  cashSalesKes: number;
  cashPaidOutKes: number;
  expectedCashKes: number;
  closingCashKes?: number;
  varianceKes?: number;
  idempotent: boolean;
}

function shiftPath(tenantId: string, branchId: string, cashierId: string): string {
  return `/tenants/${tenantId}/cashier_shift_sessions/${branchId}_${cashierId}`;
}

function fail(message: string, requestId: string, code: 'VALIDATION_ERROR' | 'CONFLICT' = 'VALIDATION_ERROR'): never {
  throw new KernelError(code, message, code === 'CONFLICT' ? 409 : 400, requestId);
}

function validateMoney(value: number, label: string, requestId: string): void {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0 || Math.round(value * 100) !== value * 100) {
    fail(`${label} must be a non-negative amount with no more than two decimal places.`, requestId);
  }
}

export class CashierShiftService {
  private async authorize(context: SecurityContext, dbkId: string, operation: string) {
    const tenantId = context.tenantContext?.tenantId ?? dbkId;
    const branchId = context.branchContext?.branchId;
    if (!branchId) fail('An active branch is required for till operations.', context.requestId);
    if (tenantId !== dbkId || context.principal.tenantId !== tenantId) {
      throw new KernelError('TENANT_ISOLATION_ERROR', 'Till operation does not belong to the authenticated business.', 403, context.requestId);
    }
    const authorization = await rbacEngine.authorizeAsync(context.principal, 'execute', 'pos:shift', {
      tenantId, branchId, requiredPermission: 'execute:sales', requestId: context.requestId,
    });
    if (!authorization.allowed) throw new KernelError('AUTHORIZATION_ERROR', authorization.reason, 403, context.requestId);
    await dbkCapabilityManager.assertCapabilityOperational(context, dbkId, 'till_reconciliation', operation);
    return { tenantId, branchId };
  }

  async getActiveShift(context: SecurityContext, dbkId: string): Promise<CashierShiftResult | null> {
    const { tenantId, branchId } = await this.authorize(context, dbkId, 'READ_CASHIER_SHIFT');
    const existing = await firestoreClient.get<Record<string, any>>(shiftPath(tenantId, branchId, context.principal.id));
    if (!existing || existing.status !== 'OPEN') return null;
    return this.toResult(existing, false);
  }

  async openShift(context: SecurityContext, dbkId: string, input: OpenCashierShiftInput): Promise<CashierShiftResult> {
    const { tenantId, branchId } = await this.authorize(context, dbkId, 'OPEN_CASHIER_SHIFT');
    if (!input || !/^[A-Za-z0-9_-]{3,120}$/.test(input.shiftId || '')) fail('A valid shift ID is required.', context.requestId);
    validateMoney(input.openingFloatKes, 'Opening float', context.requestId);
    const path = shiftPath(tenantId, branchId, context.principal.id);
    return firestoreClient.runTransaction(async (transaction) => {
      const existing = await transaction.get<Record<string, any>>(path);
      if (existing?.status === 'OPEN') {
        if (existing.shiftId === input.shiftId) {
          return this.toResult(existing, true);
        }
        fail('This cashier already has an open till shift. Close it before opening another.', context.requestId, 'CONFLICT');
      }
      const now = new Date().toISOString();
      const record = {
        shiftId: input.shiftId,
        tenantId,
        branchId,
        cashierId: context.principal.id,
        status: 'OPEN',
        openingFloatKes: input.openingFloatKes,
        cashSalesKes: 0,
        cashTransactions: 0,
        cashPaidOutKes: 0,
        expectedCashKes: input.openingFloatKes,
        openedAt: now,
        openedBy: context.principal.id,
        closedAt: null,
        updatedAt: now,
      };
      await transaction.set(path, record);
      return this.toResult(record, false);
    });
  }

  async closeShift(context: SecurityContext, dbkId: string, input: CloseCashierShiftInput): Promise<CashierShiftResult> {
    const { tenantId, branchId } = await this.authorize(context, dbkId, 'CLOSE_CASHIER_SHIFT');
    if (!input || !/^[A-Za-z0-9_-]{3,120}$/.test(input.shiftId || '')) fail('A valid shift ID is required.', context.requestId);
    validateMoney(input.closingCashKes, 'Counted closing cash', context.requestId);
    if (input.notes !== undefined && (typeof input.notes !== 'string' || input.notes.length > 500)) fail('Shift notes must not exceed 500 characters.', context.requestId);
    const path = shiftPath(tenantId, branchId, context.principal.id);
    return firestoreClient.runTransaction(async (transaction) => {
      const existing = await transaction.get<Record<string, any>>(path);
      if (!existing || existing.shiftId !== input.shiftId) fail('The requested open till shift was not found.', context.requestId, 'CONFLICT');
      if (existing.status === 'CLOSED') {
        if (Number(existing.closingCashKes) !== input.closingCashKes) fail('This shift is already closed with a different cash count.', context.requestId, 'CONFLICT');
        return this.toResult(existing, true);
      }
      if (existing.status !== 'OPEN') fail('Only an open till shift can be closed.', context.requestId, 'CONFLICT');
      const openingFloatKes = Number(existing.openingFloatKes || 0);
      const cashSalesKes = Number(existing.cashSalesKes || 0);
      const cashPaidOutKes = Number(existing.cashPaidOutKes || 0);
      const expectedCashKes = Math.round((openingFloatKes + cashSalesKes - cashPaidOutKes + Number.EPSILON) * 100) / 100;
      const varianceKes = Math.round((input.closingCashKes - expectedCashKes + Number.EPSILON) * 100) / 100;
      const now = new Date().toISOString();
      const closed = {
        ...existing,
        status: 'CLOSED',
        expectedCashKes,
        closingCashKes: input.closingCashKes,
        varianceKes,
        closeNotes: input.notes?.trim() || null,
        closedAt: now,
        closedBy: context.principal.id,
        updatedAt: now,
      };
      await transaction.set(path, closed);
      return this.toResult(closed, false);
    });
  }

  private toResult(record: Record<string, any>, idempotent: boolean): CashierShiftResult {
    return {
      shiftId: String(record.shiftId),
      status: record.status,
      openingFloatKes: Number(record.openingFloatKes || 0),
      cashSalesKes: Number(record.cashSalesKes || 0),
      cashPaidOutKes: Number(record.cashPaidOutKes || 0),
      expectedCashKes: Number(record.expectedCashKes || 0),
      ...(record.closingCashKes !== undefined ? { closingCashKes: Number(record.closingCashKes) } : {}),
      ...(record.varianceKes !== undefined ? { varianceKes: Number(record.varianceKes) } : {}),
      idempotent,
    };
  }
}

export const cashierShiftService = new CashierShiftService();
