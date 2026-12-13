import { describe, expect, it } from 'vitest';
import { isSupermarketNavigationItem } from './supermarketNavigation';

describe('isSupermarketNavigationItem', () => {
  it('keeps overview and settings available', () => {
    expect(isSupermarketNavigationItem({ id: 'nav_overview' })).toBe(true);
    expect(isSupermarketNavigationItem({ id: 'nav_settings' })).toBe(true);
  });

  it('exposes all physical-store and online-order capabilities', () => {
    for (const capabilityId of [
      'barcode_pos',
      'stock_control',
      'stock_movements',
      'supplier_registry',
      'till_reconciliation',
      'retail_expenses',
      'retail_orders',
    ]) {
      expect(isSupermarketNavigationItem({ id: `nav_${capabilityId}`, capabilityId })).toBe(true);
    }
  });

  it('does not expose unrelated business capabilities', () => {
    expect(isSupermarketNavigationItem({ id: 'student_records', capabilityId: 'student_records' })).toBe(false);
    expect(isSupermarketNavigationItem({ id: 'crm', capabilityId: 'crm' })).toBe(false);
  });
});
