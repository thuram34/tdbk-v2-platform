import type { ExperienceNavItem } from '../../experience/types';

const SUPERMARKET_CAPABILITIES = new Set([
  'barcode_pos',
  'stock_control',
  'stock_movements',
  'supplier_registry',
  'till_reconciliation',
  'retail_expenses',
  'retail_orders',
]);

export function isSupermarketNavigationItem(
  item: Pick<ExperienceNavItem, 'id' | 'capabilityId'>,
): boolean {
  return item.id === 'nav_overview'
    || item.id === 'nav_settings'
    || SUPERMARKET_CAPABILITIES.has(item.capabilityId || '');
}
