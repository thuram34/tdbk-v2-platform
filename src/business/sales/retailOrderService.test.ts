import { beforeEach, describe, expect, it } from 'vitest';
import { retailOrderService } from './retailOrderService';
import { saleTransactionService } from '../sales/saleTransactionService';
import { firestoreClient } from '../../persistence/firestore/firestoreClient';
import { branchRepository } from '../../persistence/firestore/repositories/branchRepository';
import { dbkCapabilityManager } from '../../capability/dbkCapabilityManager';
import type { SecurityContext } from '../../kernel/types';

const tenantId = 'tenant_retail_order_test';
const branchId = 'branch_main';
const productId = 'product_001';

function makeContext(overrides: Partial<SecurityContext> = {}): SecurityContext {
  return {
    requestId: `req-${Date.now()}-${Math.random()}`,
    correlationId: `corr-${Date.now()}-${Math.random()}`,
    timestamp: new Date().toISOString(),
    principal: {
      id: 'store_manager', email: 'manager@test.local', isMaster: false, tenantId, branchId,
      roles: ['STORE_OWNER'], permissions: ['execute:sales'], authTime: Date.now(), tokenSource: 'JWT',
    },
    tenantContext: { tenantId, name: 'Retail Test Store', blueprintId: 'retail_v1', status: 'ACTIVE' },
    branchContext: { branchId, name: 'Main Branch', isHeadquarters: true, status: 'ACTIVE' },
    ...overrides,
  };
}

async function seedCapabilities() {
  const context = makeContext();
  const record = dbkCapabilityManager.saveDbkCapabilityRecord(context, {
    dbkId: tenantId, capabilityId: 'sales_counter', capabilityVersion: '1.0.0',
    state: 'ENABLED', entitlement: 'ENTITLED', configurationState: { isConfigured: true },
    updatedAt: new Date().toISOString(),
  });
  await dbkCapabilityManager.persistCapabilityRecord(context, record);
}

async function seedProduct(quantityOnHand = 10) {
  await firestoreClient.set(`/tenants/${tenantId}/entities/stock_control/records/${productId}`, {
    id: productId, entityType: 'stock_control', primaryIdentifier: 'SKU-001',
    secondaryIdentifier: 'Rice 2kg', status: 'ACTIVE', branchId,
    attributes: { skuCode: 'SKU-001', itemName: 'Rice 2kg', quantityOnHand, unitPrice: 250, unitCostKes: 180 },
    createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(),
  });
}

describe('RetailOrderService', () => {
  beforeEach(async () => {
    await firestoreClient.clearAllForTesting();
    dbkCapabilityManager.clearStoreForTesting();
    await branchRepository.saveBranch(tenantId, branchId, {
      branchId, dbkId: tenantId, name: 'Main Branch', type: 'RETAIL_OUTLET',
      status: 'ACTIVE', isHeadquarters: true, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(),
    });
    await seedCapabilities();
    await seedProduct();
  });

  it('accepts orders from the isolated public shopper identity', async () => {
    const base = makeContext();
    const publicContext = makeContext({
      principal: { ...base.principal, id: 'public-shopper:test', roles: ['PUBLIC_SHOPPER'], permissions: ['execute:sales'] },
    });
    const result = await retailOrderService.createOnlineOrder(publicContext, tenantId, {
      orderId: 'public_order_001', items: [{ inventoryRecordId: productId, quantity: 2 }],
      customerName: 'Online Shopper', customerPhone: '+254700000001', fulfilmentType: 'PICKUP',
    }, true);
    expect(result).toMatchObject({ orderId: 'public_order_001', status: 'PLACED', totalAmountKes: 500 });
    const stock: any = await firestoreClient.get(`/tenants/${tenantId}/entities/stock_control/records/${productId}`);
    expect(stock.attributes.quantityReserved).toBe(2);
  });

  it('rejects public submission when the caller is not a public shopper principal', async () => {
    await expect(retailOrderService.createOnlineOrder(makeContext(), tenantId, {
      orderId: 'public_order_002', items: [{ inventoryRecordId: productId, quantity: 1 }],
      customerName: 'Online Shopper', customerPhone: '+254700000001', fulfilmentType: 'PICKUP',
    }, true)).rejects.toThrow(/public shopper context/i);
  });

  it('does not allow hidden inventory items to be ordered through the public channel', async () => {
    await firestoreClient.update(`/tenants/${tenantId}/entities/stock_control/records/${productId}`, {
      attributes: { skuCode: 'SKU-001', itemName: 'Rice 2kg', quantityOnHand: 10, unitPrice: 250, publicVisible: false },
    });
    const base = makeContext();
    const publicContext = makeContext({
      principal: { ...base.principal, id: 'public-shopper:hidden', roles: ['PUBLIC_SHOPPER'], permissions: ['execute:sales'] },
    });
    await expect(retailOrderService.createOnlineOrder(publicContext, tenantId, {
      orderId: 'public_order_hidden', items: [{ inventoryRecordId: productId, quantity: 1 }],
      customerName: 'Online Shopper', customerPhone: '+254700000001', fulfilmentType: 'PICKUP',
    }, true)).rejects.toThrow(/not available for online ordering/i);
  });

  it('reserves branch stock and records an online order in one transaction', async () => {
    const result = await retailOrderService.createOnlineOrder(makeContext(), tenantId, {
      orderId: 'web_order_001', items: [{ inventoryRecordId: productId, quantity: 3 }],
      customerName: 'Test Customer', customerPhone: '+254700000001', fulfilmentType: 'DELIVERY',
      deliveryAddress: 'Nyali, Mombasa',
    });
    expect(result).toMatchObject({ orderId: 'web_order_001', status: 'PLACED', totalAmountKes: 750, idempotent: false });
    const stock: any = await firestoreClient.get(`/tenants/${tenantId}/entities/stock_control/records/${productId}`);
    expect(stock.attributes.quantityOnHand).toBe(10);
    expect(stock.attributes.quantityReserved).toBe(3);
    const order: any = await firestoreClient.get(`/tenants/${tenantId}/entities/retail_orders/records/web_order_001`);
    expect(order.attributes.paymentStatus).toBe('PENDING');
    expect(order.attributes.channel).toBe('ONLINE');
    const reservation: any = await firestoreClient.get(`/tenants/${tenantId}/entities/stock_reservations/records/web_order_001_${productId}`);
    expect(reservation.status).toBe('ACTIVE');
  });

  it('is idempotent and rejects order ID reuse with a different cart', async () => {
    const input = {
      orderId: 'web_order_002', items: [{ inventoryRecordId: productId, quantity: 2 }],
      customerName: 'Test Customer', customerPhone: '+254700000001', fulfilmentType: 'PICKUP' as const,
    };
    const first = await retailOrderService.createOnlineOrder(makeContext(), tenantId, input);
    const retry = await retailOrderService.createOnlineOrder(makeContext(), tenantId, input);
    expect(first.idempotent).toBe(false);
    expect(retry.idempotent).toBe(true);
    await expect(retailOrderService.createOnlineOrder(makeContext(), tenantId, {
      ...input, items: [{ inventoryRecordId: productId, quantity: 4 }],
    })).rejects.toThrow(/different order details/i);
    const stock: any = await firestoreClient.get(`/tenants/${tenantId}/entities/stock_control/records/${productId}`);
    expect(stock.attributes.quantityReserved).toBe(2);
  });

  it('prevents physical POS sales from consuming stock reserved for online orders', async () => {
    await retailOrderService.createOnlineOrder(makeContext(), tenantId, {
      orderId: 'web_order_pos_guard', items: [{ inventoryRecordId: productId, quantity: 8 }],
      customerName: 'Online Customer', customerPhone: '+254700000001', fulfilmentType: 'PICKUP',
    });
    await expect(saleTransactionService.executeSale(makeContext(), tenantId, {
      saleId: 'sale_reserved_guard', items: [{ inventoryRecordId: productId, quantity: 3 }],
      paymentStatus: 'PAID', paymentMethod: 'CASH',
    })).rejects.toThrow(/insufficient stock available/i);
    const stock: any = await firestoreClient.get(`/tenants/${tenantId}/entities/stock_control/records/${productId}`);
    expect(stock.attributes.quantityOnHand).toBe(10);
    expect(stock.attributes.quantityReserved).toBe(8);
  });

  it('does not reserve stock already reserved by another online order', async () => {
    await retailOrderService.createOnlineOrder(makeContext(), tenantId, {
      orderId: 'web_order_003', items: [{ inventoryRecordId: productId, quantity: 8 }],
      customerName: 'First Customer', customerPhone: '+254700000001', fulfilmentType: 'PICKUP',
    });
    await expect(retailOrderService.createOnlineOrder(makeContext(), tenantId, {
      orderId: 'web_order_004', items: [{ inventoryRecordId: productId, quantity: 3 }],
      customerName: 'Second Customer', customerPhone: '+254700000002', fulfilmentType: 'PICKUP',
    })).rejects.toThrow(/insufficient available stock/i);
  });

  it('releases expired unaccepted order reservations when the order queue is refreshed', async () => {
    await retailOrderService.createOnlineOrder(makeContext(), tenantId, {
      orderId: 'web_order_expired', items: [{ inventoryRecordId: productId, quantity: 5 }],
      customerName: 'Expired Customer', customerPhone: '+254700000001', fulfilmentType: 'PICKUP',
      reservationMinutes: 5,
    });
    await firestoreClient.update(`/tenants/${tenantId}/entities/retail_orders/records/web_order_expired`, {
      attributes: {
        channel: 'ONLINE', customerName: 'Expired Customer', customerPhone: '+254700000001',
        fulfilmentType: 'PICKUP', items: [], totalAmountKes: 1250, paymentStatus: 'PENDING',
        paymentMethod: 'CASH', fulfilmentStatus: 'PLACED',
        reservationExpiresAt: new Date(Date.now() - 1000).toISOString(),
        reservationIds: [`web_order_expired_${productId}`],
      },
    });
    expect(await retailOrderService.expireStaleOrders(makeContext(), tenantId)).toBe(1);
    const order: any = await firestoreClient.get(`/tenants/${tenantId}/entities/retail_orders/records/web_order_expired`);
    const stock: any = await firestoreClient.get(`/tenants/${tenantId}/entities/stock_control/records/${productId}`);
    expect(order.status).toBe('CANCELLED');
    expect(stock.attributes.quantityReserved).toBe(0);
  });

  it('releases reserved stock exactly once when an order is cancelled', async () => {
    await retailOrderService.createOnlineOrder(makeContext(), tenantId, {
      orderId: 'web_order_005', items: [{ inventoryRecordId: productId, quantity: 4 }],
      customerName: 'Test Customer', customerPhone: '+254700000001', fulfilmentType: 'PICKUP',
    });
    const cancelled = await retailOrderService.transitionOrder(makeContext(), tenantId, 'web_order_005', 'CANCELLED');
    expect(cancelled.status).toBe('CANCELLED');
    expect(await retailOrderService.transitionOrder(makeContext(), tenantId, 'web_order_005', 'CANCELLED')).toMatchObject({ idempotent: true });
    const stock: any = await firestoreClient.get(`/tenants/${tenantId}/entities/stock_control/records/${productId}`);
    expect(stock.attributes.quantityReserved).toBe(0);
    expect(stock.attributes.quantityOnHand).toBe(10);
  });

  it('consumes reserved stock at dispatch and appends a stock movement', async () => {
    await retailOrderService.createOnlineOrder(makeContext(), tenantId, {
      orderId: 'web_order_006', items: [{ inventoryRecordId: productId, quantity: 2 }],
      customerName: 'Test Customer', customerPhone: '+254700000001', fulfilmentType: 'DELIVERY',
      deliveryAddress: 'Bamburi, Mombasa',
    });
    for (const status of ['ACCEPTED', 'PICKING', 'PACKED', 'READY', 'DISPATCHED'] as const) {
      await retailOrderService.transitionOrder(makeContext(), tenantId, 'web_order_006', status);
    }
    const stock: any = await firestoreClient.get(`/tenants/${tenantId}/entities/stock_control/records/${productId}`);
    expect(stock.attributes.quantityOnHand).toBe(8);
    expect(stock.attributes.quantityReserved).toBe(0);
    const movement: any = await firestoreClient.get(`/tenants/${tenantId}/entities/stock_movements/records/order_web_order_006_${productId}`);
    expect(movement.attributes.reference).toBe('web_order_006');
  });

  it('requires recorded cash before pickup completion and consumes reserved stock at collection', async () => {
    await retailOrderService.createOnlineOrder(makeContext(), tenantId, {
      orderId: 'web_order_pickup_cash', items: [{ inventoryRecordId: productId, quantity: 2 }],
      customerName: 'Pickup Customer', customerPhone: '+254700000001', fulfilmentType: 'PICKUP',
    });
    for (const status of ['ACCEPTED', 'PICKING', 'PACKED', 'READY'] as const) {
      await retailOrderService.transitionOrder(makeContext(), tenantId, 'web_order_pickup_cash', status);
    }
    await expect(retailOrderService.transitionOrder(makeContext(), tenantId, 'web_order_pickup_cash', 'COMPLETED'))
      .rejects.toThrow(/payment has been received/i);
    await retailOrderService.recordCashPayment(makeContext(), tenantId, 'web_order_pickup_cash');
    expect(await retailOrderService.recordCashPayment(makeContext(), tenantId, 'web_order_pickup_cash'))
      .toMatchObject({ paymentStatus: 'PAID', idempotent: true });
    await retailOrderService.transitionOrder(makeContext(), tenantId, 'web_order_pickup_cash', 'COMPLETED');
    const stock: any = await firestoreClient.get(`/tenants/${tenantId}/entities/stock_control/records/${productId}`);
    expect(stock.attributes.quantityOnHand).toBe(8);
    expect(stock.attributes.quantityReserved).toBe(0);
  });

  it('rejects dispatch before the order is packed and ready', async () => {
    await retailOrderService.createOnlineOrder(makeContext(), tenantId, {
      orderId: 'web_order_007', items: [{ inventoryRecordId: productId, quantity: 1 }],
      customerName: 'Test Customer', customerPhone: '+254700000001', fulfilmentType: 'PICKUP',
    });
    await expect(retailOrderService.transitionOrder(makeContext(), tenantId, 'web_order_007', 'DISPATCHED'))
      .rejects.toThrow(/cannot move/i);
  });

  it('requires an active branch and blocks cross-tenant order creation', async () => {
    const noBranch = makeContext({ branchContext: null });
    await expect(retailOrderService.createOnlineOrder(noBranch, tenantId, {
      orderId: 'web_order_008', items: [{ inventoryRecordId: productId, quantity: 1 }],
      customerName: 'Test Customer', customerPhone: '+254700000001', fulfilmentType: 'PICKUP',
    })).rejects.toThrow(/active branch/i);
    const wrongTenant = makeContext({ principal: { ...makeContext().principal, tenantId: 'other_tenant' } });
    await expect(retailOrderService.createOnlineOrder(wrongTenant, tenantId, {
      orderId: 'web_order_009', items: [{ inventoryRecordId: productId, quantity: 1 }],
      customerName: 'Test Customer', customerPhone: '+254700000001', fulfilmentType: 'PICKUP',
    })).rejects.toThrow(/tenant/i);
  });
});
