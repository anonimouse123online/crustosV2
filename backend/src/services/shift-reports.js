import { AppError } from '../errors.js';

export const SHIFT_TYPES = Object.freeze(['morning', 'night']);
export const SHIFT_REPORT_STATUSES = Object.freeze(['draft', 'submitted', 'under_review', 'correction_requested', 'rejected', 'approved']);

export function parseMoneyCents(value, field = 'amount') {
  const text = typeof value === 'number' && Number.isFinite(value) ? String(value) : String(value ?? '');
  const match = text.match(/^(\d{1,12})(?:\.(\d{1,2}))?$/);
  if (!match) throw new AppError(400, `${field} must be a nonnegative amount with up to two decimal places.`, 'INVALID_AMOUNT');
  return BigInt(match[1]) * 100n + BigInt((match[2] || '').padEnd(2, '0') || '0');
}

export function parseSignedMoneyCents(value, field = 'amount') {
  const text = String(value ?? '0');
  return text.startsWith('-') ? -parseMoneyCents(text.slice(1), field) : parseMoneyCents(text, field);
}

export function formatMoneyCents(cents) {
  const negative = cents < 0n;
  const absolute = negative ? -cents : cents;
  return `${negative ? '-' : ''}${absolute / 100n}.${String(absolute % 100n).padStart(2, '0')}`;
}

export function summarizeExpenseAmounts(expenses = []) {
  return expenses.reduce((totals, expense) => {
    const amount = parseMoneyCents(String(expense.amount ?? '0'), 'expense amount');
    totals.total += amount;
    if (expense.paymentSource === 'shift_cash_drawer' && expense.paymentMethod === 'cash') totals.drawer += amount;
    return totals;
  }, { total: 0n, drawer: 0n });
}

export function summarizeProductSales(report, productSales = []) {
  const products = productSales.reduce((totals, line) => {
    totals.quantity += Number(line.quantitySold ?? 0);
    totals.grossCents += parseSignedMoneyCents(String(line.lineTotal ?? '0'), 'product sales');
    return totals;
  }, { quantity: 0, grossCents: 0n });
  const paymentCents = ['cashSales', 'gcashSales', 'mayaSales', 'cardSales', 'bankTransferSales', 'otherNonCashSales']
    .reduce((sum, field) => sum + parseMoneyCents(String(report[field] ?? '0'), field), 0n);
  const difference = paymentCents - products.grossCents;
  return {
    totalQuantitySold: products.quantity,
    grossProductSales: formatMoneyCents(products.grossCents),
    totalRecordedPayments: formatMoneyCents(paymentCents),
    salesReconciliationDifference: formatMoneyCents(difference),
  };
}

export function validateBusinessDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) throw new AppError(400, 'Business date must use YYYY-MM-DD.', 'INVALID_BUSINESS_DATE');
  const date = new Date(`${value}T00:00:00.000Z`);
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value) throw new AppError(400, 'Business date is invalid.', 'INVALID_BUSINESS_DATE');
  return date;
}

export function manilaBusinessDate(now = new Date()) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Manila', year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(now);
  const fields = Object.fromEntries(parts.map(part => [part.type, part.value]));
  return `${fields.year}-${fields.month}-${fields.day}`;
}

export function getSundayWeekStart(businessDate) {
  const date = validateBusinessDate(businessDate);
  date.setUTCDate(date.getUTCDate() - date.getUTCDay());
  return date.toISOString().slice(0, 10);
}

export function calculateShiftFinancials(report, expenses = [], movements = [], adjustments = []) {
  const cents = (value, field) => parseMoneyCents(String(value ?? '0'), field);
  const grossSales = ['cashSales', 'gcashSales', 'mayaSales', 'cardSales', 'bankTransferSales', 'otherNonCashSales']
    .reduce((sum, field) => sum + cents(report[field], field), 0n);
  const refunds = cents(report.refunds, 'refunds');
  const discounts = cents(report.discounts, 'discounts');
  const adjustmentTotal = adjustments.reduce((sum, adjustment) => {
    const amount = cents(adjustment.amount, 'sales adjustment');
    return sum + (adjustment.direction === 'addition' ? amount : -amount);
  }, 0n);
  const reportedSales = grossSales - refunds - discounts + adjustmentTotal;
  if (reportedSales < 0n) throw new AppError(400, 'Refunds and deductions cannot exceed gross payment sales and additions.', 'INVALID_SALES_TOTAL');

  const cashRefunds = cents(report.cashRefundsPaid, 'cash refunds paid');
  if (cashRefunds > refunds) throw new AppError(400, 'Cash refunds paid cannot exceed total refunds and returns.', 'INVALID_CASH_REFUNDS');
  const drawerExpenses = expenses.reduce((sum, expense) => {
    if (expense.paymentSource !== 'shift_cash_drawer') return sum;
    if (expense.paymentMethod !== 'cash') throw new AppError(400, 'Drawer-paid expenses must use the cash payment method.', 'INVALID_EXPENSE_SOURCE');
    return sum + cents(expense.amount, 'expense amount');
  }, 0n);
  const movementCents = movements.reduce((summary, movement) => {
    const amount = cents(movement.amount, 'cash movement amount');
    if (movement.movementType === 'other_inflow' || movement.movementType === 'transfer_in') summary.cashIn += amount;
    else if (['withdrawal_before_count', 'deposit_before_count', 'transfer_out'].includes(movement.movementType)) summary.cashOut += amount;
    else throw new AppError(400, 'Cash movement type is invalid.', 'INVALID_CASH_MOVEMENT');
    return summary;
  }, { cashIn: 0n, cashOut: 0n });
  const expected = cents(report.openingCash, 'opening cash') + cents(report.cashSales, 'cash sales') + movementCents.cashIn
    - cashRefunds - drawerExpenses - movementCents.cashOut;
  const counted = report.countedClosingCash == null ? null : cents(report.countedClosingCash, 'counted closing cash');
  const variance = counted == null ? null : counted - expected;

  return {
    reportedSalesTotal: formatMoneyCents(reportedSales),
    cashExpensesTotal: formatMoneyCents(drawerExpenses),
    expectedClosingCash: formatMoneyCents(expected),
    countedClosingCash: counted == null ? null : formatMoneyCents(counted),
    cashVariance: variance == null ? null : formatMoneyCents(variance),
    varianceKind: variance == null || variance === 0n ? 'balanced' : variance < 0n ? 'shortage' : 'overage',
  };
}

export function buildShiftExpectation(branch, businessDate, report) {
  const start = branch.shiftReportingStartDate instanceof Date
    ? branch.shiftReportingStartDate.toISOString().slice(0, 10)
    : branch.shiftReportingStartDate;
  if (branch.status !== 'active') return { status: 'inactive', reportId: report?.id ?? null };
  if (report) return { status: report.status, expected: Boolean(start && businessDate >= start), reportId: report.id };
  if (!start || businessDate < start) return { status: 'not_expected_yet', expected: false, reportId: null };
  return { status: 'missing', expected: true, reportId: null };
}
