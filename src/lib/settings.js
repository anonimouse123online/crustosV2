import { api } from '@/api/client';

export const STAFF_ROLES = [
  { value: 'manager', label: 'Branch Manager' },
  { value: 'cashier', label: 'Cashier' },
  { value: 'production_staff', label: 'Production Staff' },
];

export const ROLE_LABELS = { admin: 'Super Administrator', owner: 'Branch Owner', manager: 'Branch Manager', cashier: 'Cashier', production_staff: 'Production Staff' };

export const DEFAULT_SETTINGS = {
  company_name: 'Panaderia', address: '', contact_number: '', email: '', tin: '', currency: 'PHP',
  currency_symbol: '₱', tax_rate: 12, receipt_footer: 'Thank you for your purchase!',
  default_branch_id: '', default_branch_name: '', low_stock_threshold: 10,
  default_reorder_point: 20, default_safety_stock: 5, low_stock_alerts: true,
};

export async function loadSettings() {
  const record = await api.settings.get();
  return record ? { ...DEFAULT_SETTINGS, ...record } : { ...DEFAULT_SETTINGS };
}

export async function saveSettings(settings) {
  return api.settings.save(settings);
}
