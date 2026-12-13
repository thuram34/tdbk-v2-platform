import { beforeEach, describe, expect, it } from 'vitest';
import { saleTransactionService } from './saleTransactionService';
import { cashierShiftService } from '../finance/cashierShiftService';
import { firestoreClient } from '../../persistence/firestore/firestoreClient';
import { branchRepository } from '../../persistence/firestore/repositories/branchRepository';
import { dbkCapabilityManager } from '../../capability/dbkCapabilityManager';
import type { SecurityContext } from '../../kernel/types';

const tenantId = 'tenant_retail_cash_sale_test';
const branchId = 'branch_main';
const inventoryRecordId = 'sku_cash_test';

function makeContext(): SecurityContext {
  return {
    requestId: `req-${Date.now()}-${Math.random()}`,
    correlationId: `corr-${Date.now()}-${Math.random()}`,
    timestamp: new Date().toISOString(),
    principal: {
      id: 'cashier_001', email: 'cashier@test.local', isMaster: false,
      tenantId, branchId, roles: ['CASHIER'], permissions: ['execute:sales'],
      authTime: Date.now(), tokenSource: 'JWT',
    },
    tenantContext: { tenantId, name: 'Retail Cash Test', blueprintId: 'retail_v1', status: 'ACTIVE' },
    branchContext: { branchId, name: 'Main Branch', isHeadquarters: true, status: 'ACTIVE' },
  };
}

async function seedRetailSales() {
  const context = makeContext();
  const capability = dbkCapabilityManager.saveDbkCapabilityRecord(context, {
    dbkId: tenantId, capabilityId: 'sales_counter', capabilityVersion: '1.0.0',
    state: 'ENABLED', entitlement: 'ENTITLED', configurationState: { isConfigured: true },
    updatedAt: new Date().toISOString(),
  });
  await dbkCapabilityManager.persistCapabilityRecord(context, capability);
  await firestoreClient.set(`/tenants/${tenantId}/entities/stock_control/records/${inventoryRecordId}`, {
    id: inventoryRecordId, entityType: 'stock_control', primaryIdentifier: 'SKU-CASH-01',
    secondaryIdentifier: 'Cash Test Product', status: 'ACTIVE', branchId,
    attributes: { skuCode: 'SKU-CASH-01', itemName: 'Cash Test Product', quantityOnHand: 10, unitPrice: 100, unitCostKes: 60 },
    createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(),
  });
}

describe('Retail cash sale and till integration', () => {
  beforeEach(async () => {
    await firestoreClient.clearAllForTesting();
    dbkCapabilityManager.clearStoreForTesting();
    await branchRepository.saveBranch(tenantId, branchId, {
      branchId, dbkId: tenantId, name: 'Main Branch', type: 'RETAIL_OUTLET',
      status: 'ACTIVE', isHeadquarters: true, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(),
    });
    await seedRetailSales();
  });

  it('requires an open till before committing a cash sale', async () => {
    await expect(saleTransactionService.executeSale(makeContext(), tenantId, {
      saleId: 'sale_cash_no_shift',
      items: [{ inventoryRecordId, quantity: 1 }],
      paymentMethod: 'CASH',
      paymentStatus: 'PAID',
    })).rejects.toThrow(/open a cashier till shift/i);
    const stock: any = await firestoreClient.get(`/tenants/${tenantId}/entities/stock_control/records/${inventoryRecordId}`);
    expect(stock.attributes.quantityOnHand).toBe(10);
  });

  it('updates cash sales in the same transaction and does not double-count an idempotent retry', async () => {
    const context = makeContext();
    const shift = await cashierShiftService.openShift(context, tenantId, 500);
    const input = {
      saleId: 'sale_cash_with_shift',
      items: [{ inventoryRecordId, quantity: 2 }],
      paymentMethod: 'CASH' as const,
      paymentStatus: 'PAID' as const,
    };
    const first = await saleTransactionService.executeSale(context, tenantId, input);
    const retry = await saleTransactionService.executeSale(context, tenantId, input);
    expect(first.idempotent).toBe(false);
    expect(retry.idempotent).toBe(true);
    const active = await cashierShiftService.getActiveShift(context, tenantId);
    expect(active).toMatchObject({ shiftId: shift.shiftId, cashSalesKes: 200, cashTransactions: 1 });
    const stock: any = await firestoreClient.get(`/tenants/${tenantId}/entities/stock_control/records/${inventoryRecordId}`);
    expect(stock.attributes.quantityOnHand).toBe(8);
  });
});
