import { beforeEach, describe, expect, it } from 'vitest';
import { cashierShiftService } from './cashierShiftService';
import { firestoreClient } from '../../persistence/firestore/firestoreClient';
import { branchRepository } from '../../persistence/firestore/repositories/branchRepository';
import type { SecurityContext } from '../../kernel/types';

const tenantId = 'tenant_cashier_shift_test';
const branchId = 'branch_main';

function makeContext(overrides: Partial<SecurityContext> = {}): SecurityContext {
  return {
    requestId: `req-${Date.now()}-${Math.random()}`,
    correlationId: `corr-${Date.now()}-${Math.random()}`,
    timestamp: new Date().toISOString(),
    principal: {
      id: 'cashier_001',
      email: 'cashier@test.local',
      isMaster: false,
      tenantId,
      branchId,
      roles: ['CASHIER'],
      permissions: ['execute:sales'],
      authTime: Date.now(),
      tokenSource: 'JWT',
    },
    tenantContext: {
      tenantId,
      name: 'Retail Test Tenant',
      blueprintId: 'retail_v1',
      status: 'ACTIVE',
    },
    branchContext: {
      branchId,
      name: 'Main Branch',
      isHeadquarters: true,
      status: 'ACTIVE',
    },
    ...overrides,
  };
}

describe('CashierShiftService', () => {
  beforeEach(async () => {
    await firestoreClient.clearAllForTesting();
    await branchRepository.saveBranch(tenantId, branchId, {
      branchId,
      dbkId: tenantId,
      name: 'Main Branch',
      type: 'RETAIL_OUTLET',
      status: 'ACTIVE',
      isHeadquarters: true,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    });
  });

  it('opens a persisted branch-scoped shift and prevents a second open shift for the cashier', async () => {
    const context = makeContext();
    const opened = await cashierShiftService.openShift(context, tenantId, 1500);
    expect(opened).toMatchObject({
      status: 'OPEN',
      openingFloatKes: 1500,
      cashSalesKes: 0,
      cashTransactions: 0,
      branchId,
      cashierId: 'cashier_001',
    });
    expect(await cashierShiftService.getActiveShift(context, tenantId)).toMatchObject({ shiftId: opened.shiftId, status: 'OPEN' });
    await expect(cashierShiftService.openShift(context, tenantId, 500)).rejects.toThrow(/already has an open shift/i);
  });

  it('closes a shift and records expected cash, counted cash and variance', async () => {
    const context = makeContext();
    const opened = await cashierShiftService.openShift(context, tenantId, 1000);
    const closed = await cashierShiftService.closeShift(context, tenantId, {
      declaredCashKes: 1450,
      cashDropKes: 200,
      note: 'Banked afternoon cash',
    });
    expect(closed).toMatchObject({
      shiftId: opened.shiftId,
      status: 'CLOSED',
      expectedCashKes: 800,
      declaredCashKes: 1450,
      cashDropKes: 200,
      varianceKes: 650,
      closeNote: 'Banked afternoon cash',
    });
    expect(await cashierShiftService.getActiveShift(context, tenantId)).toBeNull();
    const record: any = await firestoreClient.get(`/tenants/${tenantId}/entities/cashier_shifts/records/${opened.shiftId}`);
    expect(record.status).toBe('CLOSED');
    expect(record.attributes.varianceKes).toBe(650);
  });

  it('rejects negative amounts and cash drops larger than the available drawer balance', async () => {
    const context = makeContext();
    await expect(cashierShiftService.openShift(context, tenantId, -1)).rejects.toThrow(/valid amount/i);
    await cashierShiftService.openShift(context, tenantId, 100);
    await expect(cashierShiftService.closeShift(context, tenantId, {
      declaredCashKes: 0,
      cashDropKes: 101,
    })).rejects.toThrow(/cannot exceed the cash available/i);
    expect(await cashierShiftService.getActiveShift(context, tenantId)).toMatchObject({ status: 'OPEN' });
  });

  it('rejects cashier shifts outside the retail blueprint', async () => {
    const nonRetail = makeContext({
      tenantContext: { tenantId, name: 'Other Test Tenant', blueprintId: 'hardware_v1', status: 'ACTIVE' },
    });
    await expect(cashierShiftService.openShift(nonRetail, tenantId, 100)).rejects.toThrow(/only to retail businesses/i);
  });
  it('returns the committed reconciliation when a close request is retried after a lost response', async () => {
    const context = makeContext();
    const opened = await cashierShiftService.openShift(context, tenantId, 1000);
    const input = { declaredCashKes: 900, cashDropKes: 100, note: 'Evening banking' };
    const first = await cashierShiftService.closeShift(context, tenantId, input);
    const retry = await cashierShiftService.closeShift(context, tenantId, input);
    expect(first).toMatchObject({ shiftId: opened.shiftId, status: 'CLOSED', expectedCashKes: 900, varianceKes: 0, idempotent: false });
    expect(retry).toMatchObject({ shiftId: opened.shiftId, status: 'CLOSED', expectedCashKes: 900, varianceKes: 0, idempotent: true });
    await expect(cashierShiftService.closeShift(context, tenantId, {
      declaredCashKes: 901, cashDropKes: 100, note: 'Evening banking',
    })).rejects.toThrow(/already been closed with different reconciliation details/i);
  });

});
