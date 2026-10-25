import { base44 } from '@/api/base44Client';

export const STAFF_ROLES = [
  { value: 'admin', label: 'Administrator' },
  { value: 'manager', label: 'Branch Manager' },
  { value: 'cashier', label: 'Cashier' },
];

export const ROLE_LABELS = {
  admin: 'Administrator',
  manager: 'Branch Manager',
  cashier: 'Cashier',
};

export const DEFAULT_SETTINGS = {
  company_name: 'Panaderia',
  address: '',
  contact_number: '',
  email: '',
  tin: '',
  currency: 'PHP',
  currency_symbol: '\u20b1',
  tax_rate: 12,
  receipt_footer: 'Thank you for your purchase!',
  default_branch_id: '',
  default_branch_name: '',
  low_stock_threshold: 10,
  default_reorder_point: 20,
  default_safety_stock: 5,
  low_stock_alerts: true,
};

export async function hashPassword(password) {
  const data = new TextEncoder().encode(String(password ?? ''));
  const digest = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(digest)).map(b => b.toString(16).padStart(2, '0')).join('');
}

export async function loadSettings() {
  try {
    const records = await base44.entities.AppSetting.list('-created_date', 1);
    if (records && records.length > 0) return { ...DEFAULT_SETTINGS, ...records[0] };
  } catch (e) {
    // first run — no settings saved yet
  }
  return { ...DEFAULT_SETTINGS };
}

export async function saveSettings(settings) {
  const records = await base44.entities.AppSetting.list('-created_date', 1);
  if (records && records.length > 0) return base44.entities.AppSetting.update(records[0].id, settings);
  return base44.entities.AppSetting.create(settings);
}