const manilaDateFormatter = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Manila', year: 'numeric', month: '2-digit', day: '2-digit' });

export function manilaBusinessDate(value = new Date()) {
  return manilaDateFormatter.format(value);
}

export function addBusinessDays(dateText, days) {
  const date = new Date(`${dateText}T00:00:00.000Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

export function weekRangeForBusinessDate(dateText) {
  const date = new Date(`${dateText}T00:00:00.000Z`);
  const sunday = new Date(date);
  sunday.setUTCDate(sunday.getUTCDate() - sunday.getUTCDay());
  const saturday = new Date(sunday);
  saturday.setUTCDate(saturday.getUTCDate() + 6);
  return { start: sunday.toISOString().slice(0,10), end: saturday.toISOString().slice(0,10) };
}

const dateText = value => value instanceof Date ? value.toISOString().slice(0,10) : String(value || '').slice(0,10);
const cents = value => {
  const match = String(value ?? '').match(/^(\d{1,12})(?:\.(\d{1,2}))?$/);
  return match ? BigInt(match[1]) * 100n + BigInt((match[2] || '').padEnd(2,'0') || '0') : null;
};
const moneyNumber = centsValue => Number(centsValue) / 100;
const mean = values => values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : null;
const median = values => {
  if (!values.length) return null;
  const sorted = [...values].sort((a,b) => a-b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
};
const stddev = values => {
  if (values.length < 2) return null;
  const average = mean(values);
  return Math.sqrt(values.reduce((sum, value) => sum + ((value - average) ** 2), 0) / (values.length - 1));
};

function validObservations(values) {
  const nonnegative = values.filter(item => item.quantity >= 0);
  const quantities = nonnegative.map(item => item.quantity);
  if (quantities.length < 5) return nonnegative.map(item => ({ ...item, outlier: false }));
  const center = median(quantities);
  const mad = median(quantities.map(value => Math.abs(value - center))) || 0;
  return nonnegative.map(item => ({ ...item, outlier: item.quantity > center + Math.max(4 * mad, center * 4, 10) }));
}

function predict(values, forecastDate) {
  const reviewed = validObservations(values);
  const outliers = reviewed.filter(item => item.outlier);
  const usable = reviewed.filter(item => !item.outlier).sort((a,b) => a.date.localeCompare(b.date));
  const weekday = new Date(`${forecastDate}T12:00:00.000Z`).getUTCDay();
  const weekdayValues = usable.filter(item => new Date(`${item.date}T12:00:00.000Z`).getUTCDay() === weekday);
  let sample = usable;
  let method = 'weighted_moving_average_28d';
  if (weekdayValues.length >= 2) { sample = weekdayValues; method = 'weekday_average'; }
  else sample = usable.slice(-28);
  if (!sample.length) return { status: 'insufficient_data', forecastQty: null, method: 'insufficient_data', sampleCount: 0, range: null, outlierCount: outliers.length };
  const weights = sample.map((_, index) => index + 1);
  const weighted = sample.reduce((sum, item, index) => sum + item.quantity * weights[index], 0) / weights.reduce((sum, weight) => sum + weight, 0);
  const rangeSpread = sample.length >= 4 ? 1.96 * (stddev(sample.map(item => item.quantity)) || 0) : null;
  return {
    status: sample.length < 2 ? 'preliminary' : 'forecast',
    forecastQty: Math.max(0, Math.round(weighted)), method, sampleCount: sample.length,
    range: rangeSpread == null ? null : { lower: Math.max(0, Math.floor(weighted - rangeSpread)), upper: Math.ceil(weighted + rangeSpread), method: 'observed_sample_standard_deviation_approximation' },
    historicalPeriod: sample.length ? { from: sample[0].date, to: sample.at(-1).date } : null,
    outlierCount: outliers.length,
  };
}

function buildQuality(reports, shiftType, productObservations, asOfDate, reportingStartDate = null, shiftEnabled = true) {
  const cutoff = addBusinessDays(asOfDate, -27);
  const expectedDates = [];
  for (let i = 0; i < 28; i += 1) {
    const date = addBusinessDays(cutoff, i);
    if ((!reportingStartDate || date >= dateText(reportingStartDate)) && shiftEnabled) expectedDates.push(date);
  }
  const submittedDates = new Set(reports.filter(report => report.shiftType === shiftType && dateText(report.businessDate) >= cutoff && dateText(report.businessDate) <= asOfDate).map(report => dateText(report.businessDate)));
  const negativeCount = productObservations.filter(item => item.quantity < 0).length;
  const outlierCount = validObservations(productObservations).filter(item => item.outlier).length;
  return {
    observedShiftReports: submittedDates.size,
    expectedShiftReports: expectedDates.length,
    completeness: expectedDates.length ? Number((submittedDates.size / expectedDates.length).toFixed(3)) : null,
    missingDates: expectedDates.filter(date => !submittedDates.has(date)),
    negativeQuantityCount: negativeCount,
    flaggedOutlierCount: outlierCount,
    warnings: [
      ...(expectedDates.length && submittedDates.size < expectedDates.length ? ['Missing report days are unknown, not zero sales.'] : []),
      ...(negativeCount ? [`${negativeCount} negative product quantities are excluded from demand estimates and remain flagged.`] : []),
      ...(outlierCount ? [`${outlierCount} unusually large quantity observations are excluded from the baseline and remain flagged.`] : []),
      ...(productObservations.length < 4 ? ['Product history is limited; the forecast is preliminary.'] : []),
    ],
  };
}

export function latestApprovedReports(reports) {
  const latestApprovedByShift = new Map();
  for (const report of reports.filter(item => item.status === 'approved')) {
    const key = `${dateText(report.businessDate)}:${report.shiftType}`;
    const current = latestApprovedByShift.get(key);
    const reportRank = (report.approvedAt || report.updatedAt || report.createdAt)?.getTime?.() ?? 0;
    const currentRank = (current?.approvedAt || current?.updatedAt || current?.createdAt)?.getTime?.() ?? 0;
    if (!current || reportRank > currentRank || (reportRank === currentRank && Number(report.revision || 0) > Number(current.revision || 0))) latestApprovedByShift.set(key, report);
  }
  return [...latestApprovedByShift.values()].sort((a,b) => dateText(a.businessDate).localeCompare(dateText(b.businessDate)) || String(a.shiftType).localeCompare(String(b.shiftType)));
}

export function buildForecasts({ products, reports, horizonDays, asOf = new Date(), branch = null }) {
  const asOfDate = manilaBusinessDate(asOf);
  const targetReports = latestApprovedReports(reports);
  const observations = new Map();
  const reportByDateShift = new Map();
  const productsById = new Map(products.map(product => [product.id, product]));
  for (const report of targetReports) {
    const reportDate = dateText(report.businessDate);
    reportByDateShift.set(`${reportDate}:${report.shiftType}`, report);
    for (const line of report.productSales || []) {
      if (!productsById.has(line.productId)) continue;
      const key = `${line.productId}:${report.shiftType}`;
      const rows = observations.get(key) || [];
      const unitPriceCents = cents(line.unitPrice);
      rows.push({ date: reportDate, quantity: Number(line.quantitySold), unitPriceCents: unitPriceCents == null ? null : Number(unitPriceCents), lineTotal: Number(line.lineTotal), reportId: report.id });
      observations.set(key, rows);
    }
  }
  const forecastDays = Array.from({ length: horizonDays }, (_, index) => addBusinessDays(asOfDate, index + 1));
  const forecasts = [];
  for (const product of products) {
    for (const date of forecastDays) {
      for (const shiftType of ['morning','night']) {
        const rows = observations.get(`${product.id}:${shiftType}`) || [];
        const fitted = predict(rows, date);
        const usablePrices = rows.filter(item => item.quantity > 0 && Number.isSafeInteger(item.unitPriceCents) && item.unitPriceCents >= 0).sort((a,b) => a.date.localeCompare(b.date)).slice(-28);
        const avgPriceCents = usablePrices.length ? Math.round(mean(usablePrices.map(item => item.unitPriceCents))) : null;
        const quality = buildQuality([...reportByDateShift.values()], shiftType, rows, asOfDate, branch?.shiftReportingStartDate, shiftType === 'morning' ? branch?.morningShiftEnabled !== false : branch?.nightShiftEnabled !== false);
        forecasts.push({
          forecastDate: date, shiftType, productId: product.id, productName: product.name, unit: product.unit,
          ...fitted, averageUnitPrice: avgPriceCents == null ? null : moneyNumber(BigInt(avgPriceCents)),
          estimatedRevenue: fitted.forecastQty == null || avgPriceCents == null ? null : moneyNumber(BigInt(fitted.forecastQty) * BigInt(avgPriceCents)),
          quality,
        });
      }
    }
  }
  return forecasts;
}

export function analyzeApprovedReports(reports) {
  const uniqueReports = latestApprovedReports(reports);
  const daily = new Map();
  const weekly = new Map();
  const monthly = new Map();
  const products = new Map();
  const shiftTotals = { morning: { reports: 0, revenueCents: 0n }, night: { reports: 0, revenueCents: 0n } };
  let recordedExpensesCents = 0n;
  for (const report of uniqueReports) {
    const date = dateText(report.businessDate);
    const revenue = cents(report.reportedSalesTotal) ?? 0n;
    const week = weekRangeForBusinessDate(date).start;
    const month = date.slice(0,7);
    const apply = (map, key) => {
      const item = map.get(key) || { reports: 0, revenueCents: 0n };
      item.reports += 1; item.revenueCents += revenue; map.set(key, item);
    };
    apply(daily,date); apply(weekly,week); apply(monthly,month);
    if (shiftTotals[report.shiftType]) { shiftTotals[report.shiftType].reports += 1; shiftTotals[report.shiftType].revenueCents += revenue; }
    for (const expense of report.expenses || []) recordedExpensesCents += cents(expense.amount) ?? 0n;
    for (const line of report.productSales || []) {
      const row = products.get(line.productId) || { productId: line.productId, productName: line.productNameSnapshot, quantity: 0, revenueCents: 0n, reports: 0, negativeQuantityCount: 0 };
      row.quantity += Number(line.quantitySold);
      row.revenueCents += cents(line.lineTotal) ?? 0n;
      row.reports += 1;
      if (Number(line.quantitySold) < 0) row.negativeQuantityCount += 1;
      products.set(line.productId,row);
    }
  }
  const plain = map => [...map.entries()].sort(([a],[b]) => a.localeCompare(b)).map(([key,value]) => ({ period: key, reports: value.reports, revenue: moneyNumber(value.revenueCents) }));
  const top = [...products.values()].sort((a,b) => b.quantity-a.quantity).map(item => ({ ...item, revenue: moneyNumber(item.revenueCents), revenueCents: undefined }));
  return {
    daily: plain(daily), weekly: plain(weekly), monthly: plain(monthly),
    shiftTotals: Object.fromEntries(Object.entries(shiftTotals).map(([key,value]) => [key,{ reports: value.reports, revenue: moneyNumber(value.revenueCents) }])),
    products: top, recordedExpenses: moneyNumber(recordedExpensesCents), approvedReportCount: uniqueReports.length,
    revenueSource: 'approved_shift_reports_only',
    warnings: ['POS transactions are excluded; shift report totals are not added to POS revenue.', 'Only the latest approved shift report for each bakery date and shift contributes; corrected or non-approved reports are excluded.', 'Missing shift reports are unknown and are not treated as zero sales.'],
  };
}

export function calculateBudget({ previousWeek, proposedRevenue, productionCost, purchasingCost, operatingBudget, maximumPurchasingBudget }) {
  const centsOf = value => {
    if (value == null) return null;
    const result = cents(String(value));
    return result == null ? null : result;
  };
  const operating = centsOf(operatingBudget);
  const maxPurchase = centsOf(maximumPurchasingBudget);
  const production = centsOf(productionCost);
  const purchasing = centsOf(purchasingCost);
  const revenue = centsOf(proposedRevenue);
  const expenses = centsOf(previousWeek?.recordedExpenses);
  const cashCollected = centsOf(previousWeek?.cashCollected);
  const operatingGapLowerBound = operating == null || purchasing == null || purchasing <= operating ? null : purchasing - operating;
  return {
    previousWeekRevenue: centsOf(previousWeek?.revenue) == null ? null : moneyNumber(centsOf(previousWeek.revenue)),
    previousWeekCashCollected: cashCollected == null ? null : moneyNumber(cashCollected),
    recordedOperatingExpenses: expenses == null ? null : moneyNumber(expenses),
    proposedRevenue: revenue == null ? null : moneyNumber(revenue),
    productionCost: production == null ? null : moneyNumber(production),
    purchasingCost: purchasing == null ? null : moneyNumber(purchasing),
    estimatedProfitAfterKnownCosts: revenue == null || production == null || expenses == null ? null : moneyNumber(revenue - production - expenses),
    cashAvailableIsNotRevenue: true,
    budgetNeed: purchasing == null ? null : moneyNumber(purchasing),
    knownIngredientPurchasingNeed: purchasing == null ? null : moneyNumber(purchasing),
    operatingBudgetShortfall: operatingGapLowerBound == null ? null : moneyNumber(operatingGapLowerBound),
    purchaseBudgetShortfall: maxPurchase == null || purchasing == null ? null : moneyNumber(purchasing - maxPurchase > 0n ? purchasing - maxPurchase : 0n),
    completeness: { revenueComplete: revenue != null, ingredientCostsComplete: production != null, ingredientPurchasingComplete: purchasing != null, fullOperatingBudgetAvailable: false, expenseHistoryAvailable: expenses != null, cashHistoryAvailable: cashCollected != null },
  };
}

export function normalizeUnit(quantity, fromUnit, toUnit) {
  if (!Number.isFinite(quantity) || quantity < 0) return null;
  const from = String(fromUnit || '').trim().toLowerCase();
  const to = String(toUnit || '').trim().toLowerCase();
  if (from === to) return quantity;
  const conversions = new Map([
    ['g:kg', value => value / 1000], ['kg:g', value => value * 1000],
    ['ml:l', value => value / 1000], ['l:ml', value => value * 1000],
  ]);
  const conversion = conversions.get(`${from}:${to}`);
  return conversion ? conversion(quantity) : null;
}
