import { AppError } from '../errors.js';
import { getOperationalBranchId } from '../middleware/auth.js';
import { parseMoneyCents, parseSignedMoneyCents, summarizeProductSales } from './shift-reports.js';

const moneyText = value => String(value ?? '0');

export function buildConfirmationWarnings(report) {
  const lines = report.productSales || [];
  const summary = summarizeProductSales(report, lines);
  const warnings = [];
  const cashVariance = report.cashVariance == null
    ? null
    : parseSignedMoneyCents(moneyText(report.cashVariance), 'cash variance');
  const reconciliation = parseSignedMoneyCents(summary.salesReconciliationDifference, 'sales reconciliation');
  const reportedSales = parseMoneyCents(moneyText(report.reportedSalesTotal), 'reported sales');

  if (report.countedClosingCash == null) {
    warnings.push({ code: 'cash_count_missing', severity: 'material', message: 'A counted closing cash amount is missing.' });
  }
  if (cashVariance != null && cashVariance !== 0n) {
    warnings.push({
      code: cashVariance < 0n ? 'cash_shortage' : 'cash_overage',
      severity: 'material',
      amount: (cashVariance < 0n ? '-' : '') + `${(cashVariance < 0n ? -cashVariance : cashVariance) / 100n}.${String((cashVariance < 0n ? -cashVariance : cashVariance) % 100n).padStart(2, '0')}`,
      message: cashVariance < 0n ? 'Cash count is below expected closing cash.' : 'Cash count is above expected closing cash.',
    });
  }
  if (reconciliation !== 0n) {
    warnings.push({ code: 'sales_reconciliation', severity: 'material', amount: summary.salesReconciliationDifference, message: 'Payment totals and recorded product sales do not reconcile.' });
  }
  if (reportedSales > 0n && (lines.length === 0 || summary.totalQuantitySold <= 0)) {
    warnings.push({ code: 'product_quantities_missing', severity: 'material', message: 'Reported sales have no positive product quantities recorded.' });
  }
  const negativeLines = lines.filter(line => Number(line.quantitySold) < 0);
  if (negativeLines.length) {
    warnings.push({
      code: 'negative_product_quantity', severity: 'material',
      products: negativeLines.map(line => line.productNameSnapshot),
      message: `${negativeLines.length} product line${negativeLines.length === 1 ? '' : 's'} has a negative calculated quantity sold.`,
    });
  }
  return warnings;
}

export function assertReportConfirmationAccess(user, report) {
  if (!['admin', 'owner'].includes(user?.role)) throw new AppError(403, 'This account cannot confirm shift reports.', 'FORBIDDEN');
  const operationalBranchId = getOperationalBranchId(user);
  if (!operationalBranchId) throw new AppError(403, 'This account is not assigned to an active operational bakery.', 'OPERATIONAL_BRANCH_REQUIRED');
  if (report.branchId !== operationalBranchId) throw new AppError(403, 'Reports outside your assigned bakery cannot be confirmed.', 'BRANCH_FORBIDDEN');
  return report.reporterId === user.sub;
}

export function requireConfirmationAcknowledgement(input, warnings) {
  if (input?.acknowledged !== true) throw new AppError(400, 'Acknowledge the report review before confirming.', 'CONFIRMATION_ACKNOWLEDGEMENT_REQUIRED');
  const explanation = String(input.explanation || '').trim();
  if (warnings.length && explanation.length < 3) {
    throw new AppError(400, 'Explain the reconciliation, cash, or product-quantity issues before confirming.', 'CONFIRMATION_NOTE_REQUIRED');
  }
  return explanation;
}

