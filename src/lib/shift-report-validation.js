import { formatPesoCents, parsePesoCents } from './shift-report-currency.js';

const moneyPattern = /^\d{1,12}(?:\.\d{1,2})?$/;
const quantityPattern = /^\d{1,9}$/;

export function getShiftReportValidationIssues(form, action = 'save') {
  const issues = [];
  const requiredMoneyFields = ['cashSales','gcashSales','mayaSales','cardSales','bankTransferSales','otherNonCashSales','refunds','discounts','cashRefundsPaid','openingCash'];
  for (const field of requiredMoneyFields) {
    if (!moneyPattern.test(String(form[field] ?? ''))) issues.push({ code: 'INVALID_AMOUNT', fieldIds: [field], message: 'Enter a non-negative amount with up to two decimal places.' });
  }

  const refunds = parsePesoCents(form.refunds);
  const cashRefunds = parsePesoCents(form.cashRefundsPaid);
  if (refunds != null && cashRefunds != null && cashRefunds > refunds) {
    issues.push({ code: 'INVALID_CASH_REFUNDS', fieldIds: ['refunds','cashRefundsPaid'], message: `You recorded ${formatPesoCents(cashRefunds)} in cash refunds, but total customer refunds are ${formatPesoCents(refunds)}. Cash refunds must be part of the total refunds.` });
  }

  for (let index = 0; index < form.productSales.length; index += 1) {
    const row = form.productSales[index];
    const prefix = `product-${index}`;
    if (!row.productId) issues.push({ code: 'PRODUCT_REQUIRED', fieldIds: [`${prefix}-product`], message: `Choose a catalog product for product row ${index + 1}.` });
    for (const [field, label] of [['beginningQty','Beginning stock'],['producedQty','Produced quantity'],['pullOutQty','Pull-outs'],['deliveryOutQty','Delivery out'],['returnsInQty','Returns in'],['endingBalance','Ending balance']]) {
      if (!quantityPattern.test(String(row[field] ?? ''))) issues.push({ code: 'INVALID_PRODUCT_QUANTITY', fieldIds: [`${prefix}-${field}`], message: `${label} must be a whole number of zero or more.` });
    }
    if (row.kg !== '' && !/^\d{1,7}(?:\.\d{1,3})?$/.test(String(row.kg))) issues.push({ code: 'INVALID_PRODUCT_KG', fieldIds: [`${prefix}-kg`], message: 'KG must be non-negative and use no more than three decimal places.' });
    if (!moneyPattern.test(String(row.unitPrice ?? ''))) issues.push({ code: 'INVALID_AMOUNT', fieldIds: [`${prefix}-unitPrice`], message: 'Enter a non-negative unit price with up to two decimal places.' });
    if (row.openingStockSource === 'manual' && String(row.openingStockExplanation || '').trim().length < 3) issues.push({ code: 'OPENING_STOCK_EXPLANATION_REQUIRED', fieldIds: [`${prefix}-openingStockExplanation`], message: 'Explain where the verified opening stock came from.' });
    const fields = ['beginningQty','producedQty','returnsInQty','pullOutQty','deliveryOutQty','endingBalance'];
    if (fields.every(field => quantityPattern.test(String(row[field] ?? '')))) {
      const available = Number(row.beginningQty) + Number(row.producedQty) + Number(row.returnsInQty) - Number(row.pullOutQty) - Number(row.deliveryOutQty);
      const quantitySold = available - Number(row.endingBalance);
      if (quantitySold < 0 && String(row.discrepancyExplanation || '').trim().length < 3) issues.push({ code: 'PRODUCT_DISCREPANCY_EXPLANATION_REQUIRED', fieldIds: [`${prefix}-discrepancyExplanation`], message: `Calculated quantity sold is ${quantitySold}. Check stock movements and explain the negative quantity or correct the counts.` });
    }
  }

  for (const [index, row] of form.expenses.entries()) {
    if (!String(row.description || '').trim()) issues.push({ code: 'EXPENSE_DESCRIPTION_REQUIRED', fieldIds: [`expense-${index}-description`], message: `Add a description for expense ${index + 1}.` });
    if (!moneyPattern.test(String(row.amount ?? ''))) issues.push({ code: 'INVALID_AMOUNT', fieldIds: [`expense-${index}-amount`], message: `Enter a valid amount for expense ${index + 1}.` });
  }
  for (const [index, row] of form.cashMovements.entries()) {
    if (!String(row.description || '').trim()) issues.push({ code: 'CASH_MOVEMENT_DESCRIPTION_REQUIRED', fieldIds: [`movement-${index}-description`], message: `Describe cash movement ${index + 1}.` });
    if (!moneyPattern.test(String(row.amount ?? ''))) issues.push({ code: 'INVALID_AMOUNT', fieldIds: [`movement-${index}-amount`], message: `Enter a valid amount for cash movement ${index + 1}.` });
  }
  for (const [index, row] of form.salesAdjustments.entries()) {
    if (!String(row.description || '').trim()) issues.push({ code: 'SALES_ADJUSTMENT_DESCRIPTION_REQUIRED', fieldIds: [`adjustment-${index}-description`], message: `Describe sales adjustment ${index + 1}.` });
    if (!moneyPattern.test(String(row.amount ?? ''))) issues.push({ code: 'INVALID_AMOUNT', fieldIds: [`adjustment-${index}-amount`], message: `Enter a valid amount for sales adjustment ${index + 1}.` });
  }

  if (action === 'submit') {
    if (!form.businessDate) issues.push({ code: 'INVALID_BUSINESS_DATE', fieldIds: ['businessDate'], message: 'Choose the business date for this shift.' });
    if (form.countedClosingCash === '' || !moneyPattern.test(String(form.countedClosingCash ?? ''))) issues.push({ code: 'CLOSING_COUNT_REQUIRED', fieldIds: ['countedClosingCash'], message: 'Enter the actual cash counted in the drawer before submitting.' });
    const count = parsePesoCents(form.countedClosingCash);
    const opening = parsePesoCents(form.openingCash);
    const cash = parsePesoCents(form.cashSales);
    const cashRefundAmount = parsePesoCents(form.cashRefundsPaid);
    if (count != null && opening != null && cash != null && cashRefundAmount != null) {
      const drawerExpenses = form.expenses.filter(item => item.paymentSource === 'shift_cash_drawer').reduce((sum, item) => sum + (parsePesoCents(item.amount) ?? 0n), 0n);
      const cashIn = form.cashMovements.filter(item => ['other_inflow','transfer_in'].includes(item.movementType)).reduce((sum, item) => sum + (parsePesoCents(item.amount) ?? 0n), 0n);
      const cashOut = form.cashMovements.filter(item => ['withdrawal_before_count','deposit_before_count','transfer_out'].includes(item.movementType)).reduce((sum, item) => sum + (parsePesoCents(item.amount) ?? 0n), 0n);
      const variance = count - opening - cash - cashIn + cashRefundAmount + drawerExpenses + cashOut;
      if (variance !== 0n && String(form.cashierExplanation || '').trim().length < 3) issues.push({ code: 'CASH_EXPLANATION_REQUIRED', fieldIds: ['cashierExplanation'], message: `${variance < 0n ? 'Shortage' : 'Overage'} of ${formatPesoCents(variance < 0n ? -variance : variance)}: explain the cash variance before submitting.` });
    }
  }
  return issues;
}

export function mapShiftReportApiError(error) {
  const mappings = {
    INVALID_CASH_REFUNDS: { title: 'Cash refund amount needs correction', fieldIds: ['refunds','cashRefundsPaid'], message: 'Cash refunds paid cannot exceed total refunds and returns. Record the actual total refunds and the portion paid from the drawer.' },
    PRODUCT_DISCREPANCY_EXPLANATION_REQUIRED: { title: 'Explain the inventory discrepancy', message: 'The recorded stock movements result in a negative sales quantity. Check beginning stock, production, returns, pull-outs, deliveries, and ending stock. If the negative quantity is correct, add an explanation.' },
    INVALID_SALES_TOTAL: { title: 'Sales total needs review', fieldIds: ['refunds','discounts'], message: 'Refunds and deductions exceed gross payment sales and declared additions. Review payments, refunds, discounts, and adjustments.' },
    OPENING_STOCK_EXPLANATION_REQUIRED: { title: 'Explain the opening stock', message: 'No previous shift record supplied this opening quantity. Enter the verified starting quantity and explain its source.' },
    OPENING_STOCK_CARRYOVER_MISMATCH: { title: 'Opening stock does not match the prior shift', message: 'Use the prior shift’s recorded ending balance or change the source to a verified manual count and explain it.' },
    CLOSING_COUNT_REQUIRED: { title: 'Closing cash count is missing', fieldIds: ['countedClosingCash'], message: 'Enter the actual cash physically counted in the drawer.' },
    CASH_EXPLANATION_REQUIRED: { title: 'Explain the cash variance', fieldIds: ['cashierExplanation'], message: 'A cash shortage or overage needs an explanation before submission.' },
    INVALID_SHIFT_TIME: { title: 'Shift time is invalid', fieldIds: ['shiftEndTime'], message: 'The shift end must be after the start. For a Night shift crossing midnight, enter the next-day end time.' },
    SHIFT_REPORT_EXISTS: { title: 'A report already exists for this shift', message: 'A report already exists for this bakery, business date, and shift. Open the existing report if it is available to your account.' },
    SHIFT_REPORT_VERSION_CONFLICT: { title: 'This report changed elsewhere', message: 'Your entries are still on this form. Refresh the report, compare the saved values, then try again.' },
    INVALID_PRODUCT_QUANTITY: { title: 'Check the product quantities', message: 'Product stock counts must be whole numbers of zero or more. Quantity sold is calculated from the stock movements.' },
    INVALID_PRODUCT_KG: { title: 'Check the KG value', message: 'KG must be non-negative and use no more than three decimal places.' },
    INVALID_PRODUCT_TOTAL: { title: 'Product amount is too large', message: 'Check the unit price and calculated quantity for this product.' },
    PRODUCT_UNAVAILABLE: { title: 'Product is unavailable', message: 'Refresh the product list and choose an active product from your assigned bakery.' },
    BRANCH_FORBIDDEN: { title: 'This bakery is not available for this report', message: 'Reports can only be created and edited for the bakery assigned to your account.' },
    OPERATIONAL_BRANCH_REQUIRED: { title: 'Bakery assignment is missing', message: 'Your account has no active operational bakery. Ask an administrator to configure the account.' },
  };
  const match = mappings[error?.code];
  if (match) return { ...match, code: error.code, action: error.code === 'SHIFT_REPORT_EXISTS' ? 'find-existing' : null };
  return { code: error?.code || 'UNKNOWN', title: 'Could not save this shift report', message: error?.message || 'Please review the highlighted fields and try again.' };
}

export function getAttachmentStatus({ uploading, saved, selected, removed, error }) {
  if (uploading) return 'uploading';
  if (error) return 'failed';
  if (saved) return 'saved';
  if (selected) return 'selected';
  if (removed) return 'removed';
  return 'empty';
}
