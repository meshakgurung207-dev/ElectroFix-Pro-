import { MenuVisibilityMode, ShopSettings, ViewId } from '../types';

export type StandardMenuId = Exclude<ViewId, 'owner'>;

export const DEFAULT_MENU_VISIBILITY: Record<StandardMenuId, MenuVisibilityMode> = {
  dashboard: 'all',
  repairs: 'all',
  inventory: 'all',
  pos: 'all',
  cashbook: 'owner_only',
  staff: 'owner_only',
  backup: 'owner_only',
};

export interface StandardMenuMeta {
  id: StandardMenuId;
  label: string;
  description: string;
}

export const STANDARD_MENU_META: StandardMenuMeta[] = [
  {
    id: 'dashboard',
    label: 'Live Dashboard',
    description: 'Overview KPIs, weekly revenue graph, recent repairs, and stock snapshot.',
  },
  {
    id: 'repairs',
    label: 'Repair Tickets',
    description: 'Device check-in, repair status tracking, parts used, and receipts.',
  },
  {
    id: 'inventory',
    label: 'Inventory & Stock',
    description: 'Retail products, spare parts, restock logs, categories, and label printing.',
  },
  {
    id: 'pos',
    label: 'POS & Live Sales',
    description: 'Billing terminal, cart checkout, direct sales, and invoice history.',
  },
  {
    id: 'cashbook',
    label: 'Cashbook',
    description: 'Daily income and expense ledger across Cash, eSewa, Khalti, and Bank.',
  },
  {
    id: 'staff',
    label: 'Staff & Salary',
    description: 'Team roster, roles, BS attendance calendar, advances, and payroll.',
  },
  {
    id: 'backup',
    label: 'Accounts & Backup',
    description: 'JSON/CSV backups and Google Sheets synchronization.',
  },
];

export const VISIBILITY_OPTIONS: {
  value: MenuVisibilityMode;
  label: string;
}[] = [
  { value: 'all', label: 'All Users' },
  { value: 'owner_only', label: 'Admin Only' },
  { value: 'hidden', label: 'Hidden' },
];

export function getMenuVisibility(
  settings: ShopSettings,
  menuId: StandardMenuId
): MenuVisibilityMode {
  const configured = settings.menuVisibility?.[menuId];
  if (configured === 'all' || configured === 'owner_only' || configured === 'hidden') {
    return configured;
  }
  return DEFAULT_MENU_VISIBILITY[menuId];
}

export function getDashboardChartVisibility(settings: ShopSettings): MenuVisibilityMode {
  const configured = settings.dashboardWeeklyChartVisibility;
  if (configured === 'all' || configured === 'owner_only' || configured === 'hidden') {
    return configured;
  }
  return 'all';
}

export function isVisibleForRole(mode: MenuVisibilityMode, isOwner: boolean): boolean {
  if (mode === 'hidden') return false;
  if (mode === 'owner_only') return isOwner;
  return true;
}
