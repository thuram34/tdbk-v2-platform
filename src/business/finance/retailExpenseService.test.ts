import { beforeEach, describe, expect, it } from 'vitest';
import { retailExpenseService } from './retailExpenseService';
import { cashierShiftService } from './cashierShiftService';
import { firestoreClient } from '../../persistence/firestore/firestoreClient';
import { branchRepository } from '../../persistence/firestore/repositories/branchRepository';
import type { SecurityContext } from '../../kernel/types';

const tenantId = 'tenant_retail_expense_test';
const branchId = 'branch_main';

function makeContext(overrides: Partial<SecurityContext> = {}): SecurityContext {
  return {
    requestId: `req-${Date.now()}-${Math.random()}`,
    correlationId: `corr-${Date.now()}-${Math.random()}`,
    timestamp: new Date().toISOString(),
    principal: {
      id: 'store_owner_001',
      email: 'owner@test.local',
      isMaster: false,
      tenantId,
      branchId,
      roles: ['STORE_OWNER'],
      permissions: ['manage:finance', 'execute:sales'],
      authTime: Date.now(),
      tokenSource: 'JWT',
    },
    tenantContext: { tenantId, name: 'Retail Expense Test', blueprintId: 'retail_v1', status: 'ACTIVE' },
    branchContext: { branchId, name: 'Main Branch', isHeadquarters: true, status: 'ACTIVE' },
    ...overrides,
  };
}

describe('RetailExpenseService', () => {
  beforeEach(async () => {
    await firestoreClient.clearAllForTesting();
    await branchRepository.saveBranch(tenantId, branchId, {
      branchId, dbkId: tenantId, name: 'Main Branch', type: 'RETAIL_OUTLET',
      status: 'ACTIVE', isHeadquarters: true, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(),
    });
  });

  it('records a branch expense and deducts cash expenses from the open till atomically', async () => {
    const context = makeContext();
    const shift = await cashierShiftService.openShift(context, tenantId, 1000);
    const expense = await retailExpenseService.create(context, tenantId, {
      expenseId: 'expense_cash_00000001',
      amountKes: 250,
      category: 'UTILITIES',
      paymentMethod: 'CASH',
      description: 'Electricity tokens',
      receiptReference: 'KPLC-REF-001',
    });
    expect(expense).toMatchObject({
      entityType: 'retail_expenses',
      branchId,
      attributes: {
        amountKes: 250,
        category: 'UTILITIES',
        paymentMethod: 'CASH',
        description: 'Electricity tokens',
      },
    });
    const active = await cashierShiftService.getActiveShift(context, tenantId);
    expect(active).toMatchObject({ shiftId: shift.shiftId, cashExpensesKes: 250, cashExpenseTransactions: 1 });
    const closed = await cashierShiftService.closeShift(context, tenantId, {
      declaredCashKes: 750,
      cashDropKes: 0,
    });
    expect(closed.expectedCashKes).toBe(750);
    expect(closed.varianceKes).toBe(0);
  });

  it('lists only expenses for the active branch', async () => {
    const context = makeContext();
    await retailExpenseService.create(context, tenantId, {
      expenseId: 'expense_mpesa_00000001',
      amountKes: 120,
      category: 'CLEANING',
      paymentMethod: 'MPESA',
      description: 'Cleaning supplies',
    });
    const records = await retailExpenseService.list(context, tenantId);
    expect(records).toHaveLength(1);
    expect(records[0].branchId).toBe(branchId);
  });

  it('rejects invalid expense amounts and descriptions', async () => {
    const context = makeContext();
    await expect(retailExpenseService.create(context, tenantId, {
      expenseId: 'expense_invalid_0001', amountKes: 0, category: 'OTHER', paymentMethod: 'MPESA', description: 'Invalid',
    })).rejects.toThrow(/greater than KES 0/i);
    await expect(retailExpenseService.create(context, tenantId, {
      expenseId: 'expense_invalid_0002', amountKes: 100, category: 'OTHER', paymentMethod: 'MPESA', description: 'x',
    })).rejects.toThrow(/3-240 characters/i);
  });

  it('does not double-count an identical expense retry and rejects key reuse with changed details', async () => {
    const context = makeContext();
    await cashierShiftService.openShift(context, tenantId, 500);
    const input = {
      expenseId: 'expense_retry_0000001',
      amountKes: 75,
      category: 'SUPPLIES',
      paymentMethod: 'CASH',
      description: 'Packing tape',
    };
    const first = await retailExpenseService.create(context, tenantId, input);
    const retry = await retailExpenseService.create(context, tenantId, input);
    expect(first.idempotent).toBe(false);
    expect(retry.idempotent).toBe(true);
    const active = await cashierShiftService.getActiveShift(context, tenantId);
    expect(active?.cashExpensesKes).toBe(75);
    await expect(retailExpenseService.create(context, tenantId, {
      ...input, amountKes: 100,
    })).rejects.toThrow(/different details/i);
  });

  it('requires an open till before recording cash expenses', async () => {
    await expect(retailExpenseService.create(makeContext(), tenantId, {
      expenseId: 'expense_no_shift_0001', amountKes: 100, category: 'OTHER', paymentMethod: 'CASH', description: 'Small cash purchase',
    })).rejects.toThrow(/open a cashier till shift/i);
  });
});
