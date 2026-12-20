import { formatMoneyCents, parseMoneyCents, parseSignedMoneyCents } from './shift-reports.js';

const REPORTABLE_STATUSES = new Set(['draft', 'submitted', 'under_review', 'correction_requested', 'approved']);
const PAYMENT_METHOD_FIELDS = Object.freeze({
  cash: 'cashSales',
  gcash: 'gcashSales',
  maya: 'mayaSales',
  card: 'cardSales',
  bankTransfer: 'bankTransferSales',
  otherNonCash: 'otherNonCashSales',
});

const moneyCents = (value, field = 'amount') => parseMoneyCents(String(value ?? '0'), field);
const signedCents = (value, field = 'amount') => parseSignedMoneyCents(String(value ?? '0'), field);

function reportProductSalesCents(report) {
  return (report.productSales || []).reduce((sum, line) => sum + signedCents(line.lineTotal, 'product sales'), 0n);
}

function reportRecordedSalesCents(report) {
  const reported = moneyCents(report.reportedSalesTotal, 'reported sales');
  // Imported drafts may contain mapped product lines but no payment totals. Use that
  // one persisted representation as a fallback instead of adding it to reported sales.
  return reported > 0n || !report.importJobId || !report.productSales?.length
    ? reported
    : reportProductSalesCents(report);
}

/**
 * Summarize persisted shift reports for a dashboard date or period.
 * Import payload rows are intentionally not accepted here: only report records and
 * their persisted child rows count, so confirming an import cannot count it twice.
 */
export function summarizeDashboardShiftReports(reports = []) {
  const usableReports = reports.filter(report => REPORTABLE_STATUSES.has(report.status));
  const totals = {
    recordedSales: 0n,
    confirmedSales: 0n,
    provisionalSales: 0n,
    recordedExpenses: 0n,
    provisionalExpenses: 0n,
    morningSales: 0n,
    nightSales: 0n,
    provisionalMorningSales: 0n,
    provisionalNightSales: 0n,
    morningReportCount: 0,
    nightReportCount: 0,
    productsSold: 0,
    paymentMethodTotals: Object.fromEntries(Object.keys(PAYMENT_METHOD_FIELDS).map(key => [key, 0n])),
    provisionalPaymentMethodTotals: Object.fromEntries(Object.keys(PAYMENT_METHOD_FIELDS).map(key => [key, 0n])),
  };
  const productRows = new Map();
  const categoryRows = new Map();
  let hasPaymentData = false;
  let grossMarginCents = 0n;
  let grossMarginAvailable = true;
  let hasCostBasis = false;

  for (const report of usableReports) {
    const provisional = report.status !== 'approved';
    const sales = reportRecordedSalesCents(report);
    totals.recordedSales += sales;
    if (provisional) totals.provisionalSales += sales;
    else totals.confirmedSales += sales;
    if (report.shiftType === 'morning') {
      totals.morningReportCount += 1;
      totals.morningSales += sales;
      if (provisional) totals.provisionalMorningSales += sales;
    } else if (report.shiftType === 'night') {
      totals.nightReportCount += 1;
      totals.nightSales += sales;
      if (provisional) totals.provisionalNightSales += sales;
    }

    for (const expense of report.expenses || []) {
      const amount = moneyCents(expense.amount, 'expense amount');
      totals.recordedExpenses += amount;
      if (provisional) totals.provisionalExpenses += amount;
    }

    for (const [method, field] of Object.entries(PAYMENT_METHOD_FIELDS)) {
      const amount = moneyCents(report[field], field);
      totals.paymentMethodTotals[method] += amount;
      if (provisional) totals.provisionalPaymentMethodTotals[method] += amount;
      if (amount > 0n) hasPaymentData = true;
    }

    const lines = report.productSales || [];
    const productSales = reportProductSalesCents(report);
    if ((sales > 0n && !lines.length) || (lines.length > 0 && productSales !== sales)) grossMarginAvailable = false;
    for (const line of lines) {
      const quantity = Number(line.quantitySold ?? 0);
      const lineSales = signedCents(line.lineTotal, 'product sales');
      const name = line.productNameSnapshot || line.product?.name || 'Product';
      const category = typeof line.product?.category === 'string' && line.product.category.trim()
        ? line.product.category.trim()
        : null;
      const key = line.productId || name;
      const product = productRows.get(key) || { productId: line.productId || null, productName: name, category, quantitySold: 0, sales: 0n, provisionalSales: 0n };
      product.quantitySold += quantity;
      product.sales += lineSales;
      if (provisional) product.provisionalSales += lineSales;
      if (!product.category && category) product.category = category;
      productRows.set(key, product);
      totals.productsSold += quantity;

      if (category) {
        const categoryRow = categoryRows.get(category) || { category, sales: 0n, provisionalSales: 0n };
        categoryRow.sales += lineSales;
        if (provisional) categoryRow.provisionalSales += lineSales;
        categoryRows.set(category, categoryRow);
      }

      if (quantity > 0) {
        hasCostBasis = true;
        if (line.product?.costPrice == null) grossMarginAvailable = false;
        else grossMarginCents += lineSales - moneyCents(line.product.costPrice, 'product cost') * BigInt(quantity);
      }
    }
  }

  const formatMap = values => Object.fromEntries(Object.entries(values).map(([key, value]) => [key, formatMoneyCents(value)]));
  const productSales = [...productRows.values()].map(row => ({
    productId: row.productId,
    productName: row.productName,
    category: row.category,
    quantitySold: row.quantitySold,
    sales: formatMoneyCents(row.sales),
    provisionalSales: formatMoneyCents(row.provisionalSales),
  })).sort((a, b) => b.quantitySold - a.quantitySold || a.productName.localeCompare(b.productName));
  const categorySales = [...categoryRows.values()].map(row => ({
    category: row.category,
    sales: formatMoneyCents(row.sales),
    provisionalSales: formatMoneyCents(row.provisionalSales),
  })).sort((a, b) => a.category.localeCompare(b.category));

  return {
    financials: {
      recordedSales: formatMoneyCents(totals.recordedSales),
      confirmedSales: formatMoneyCents(totals.confirmedSales),
      provisionalSales: formatMoneyCents(totals.provisionalSales),
      recordedExpenses: formatMoneyCents(totals.recordedExpenses),
      provisionalExpenses: formatMoneyCents(totals.provisionalExpenses),
      salesLessRecordedExpenses: formatMoneyCents(totals.recordedSales - totals.recordedExpenses),
      morningSales: formatMoneyCents(totals.morningSales),
      nightSales: formatMoneyCents(totals.nightSales),
      provisionalMorningSales: formatMoneyCents(totals.provisionalMorningSales),
      provisionalNightSales: formatMoneyCents(totals.provisionalNightSales),
      morningReportCount: totals.morningReportCount,
      nightReportCount: totals.nightReportCount,
      grossMargin: grossMarginAvailable && hasCostBasis ? formatMoneyCents(grossMarginCents) : null,
      grossMarginAvailable: grossMarginAvailable && hasCostBasis,
      paymentMethodsAvailable: hasPaymentData,
      paymentMethodTotals: formatMap(totals.paymentMethodTotals),
      provisionalPaymentMethodTotals: formatMap(totals.provisionalPaymentMethodTotals),
      provisionalReportCount: usableReports.filter(report => report.status !== 'approved').length,
      reportCount: usableReports.length,
    },
    productsSold: totals.productsSold,
    productSales,
    categorySales,
  };
}
