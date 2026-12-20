import { formatImportedSourceDate, formatImportedSourceValue } from './ImportedSourceRowDetails';

const labels = {
  beginningQty: 'Beginning Stock', beginning_qty: 'Beginning Stock',
  producedQty: 'Newly Produced', produced_qty: 'Newly Produced',
  pullOutQty: 'Pull-outs', pull_out_qty: 'Pull-outs',
  deliveryReturnQty: 'Deliveries Out / Returns In', delivery_return_qty: 'Deliveries Out / Returns In',
  deliveryOutQty: 'Deliveries Out', delivery_out_qty: 'Deliveries Out',
  returnsInQty: 'Returns In', returns_in_qty: 'Returns In',
  endingQty: 'Recorded Ending Stock', ending_qty: 'Recorded Ending Stock',
  expectedEndingQty: 'Calculated Ending Stock', calculatedEndingStock: 'Calculated Ending Stock',
  quantitySold: 'Quantity Sold', quantity_sold: 'Quantity Sold',
  unitPrice: 'Unit Price', unit_price: 'Unit Price',
  totalAmount: 'Recorded Total Sales', total_amount: 'Recorded Total Sales', salesAmount: 'Recorded Total Sales',
  lineSales: 'Calculated Total Sales', calculatedProductSales: 'Calculated Product Sales',
  productSalesSubtotal: 'Recorded Product Sales Subtotal',
  previousNightEndingQty: 'Previous Night Ending Stock', morningBeginningQty: 'Morning Beginning Stock',
  expectedMorningBeginningQty: 'Calculated Morning Beginning Stock',
  typicalUpperRange: 'Typical Upper Range', observedUnitPrices: 'Observed Unit Prices',
  sourceRowCount: 'Source Row Count', productNames: 'Product Names', sampleCount: 'Sample Size',
  missingAmountCount: 'Missing Amount Count', salesSubtotal: 'Recorded Sales Subtotal',
  presentShift: 'Shift Present in Workbook',
};

const stockKeys = new Set(['beginningQty','beginning_qty','producedQty','produced_qty','pullOutQty','pull_out_qty','deliveryReturnQty','delivery_return_qty','deliveryOutQty','delivery_out_qty','returnsInQty','returns_in_qty','endingQty','ending_qty','expectedEndingQty','calculatedEndingStock','previousNightEndingQty','morningBeginningQty','expectedMorningBeginningQty','quantitySold','quantity_sold','typicalUpperRange']);
const moneyKeys = new Set(['unitPrice','unit_price','totalAmount','total_amount','salesAmount','lineSales','calculatedProductSales','productSalesSubtotal','salesSubtotal','observedUnitPrices']);
const labelFor = key => labels[key] || String(key).replaceAll('_', ' ').replace(/([a-z])([A-Z])/g, '$1 $2').replace(/^./, char => char.toUpperCase());
const isMissing = value => value === null || value === undefined || value === '';

function formatValue(key, value) {
  if (isMissing(value)) return 'Not recorded';
  if (key === 'businessDate' || key === 'date') return formatImportedSourceDate(value);
  if (moneyKeys.has(key)) return Array.isArray(value) ? value.map(item => formatImportedSourceValue(item, 'money')).join(', ') : formatImportedSourceValue(value, 'money');
  if (stockKeys.has(key)) return `${formatImportedSourceValue(value, 'quantity')} pcs`;
  if (typeof value === 'number') return formatImportedSourceValue(value, 'quantity');
  if (Array.isArray(value)) return value.join(', ');
  return String(value);
}

const getFirst = (values, keys) => {
  for (const key of keys) if (Object.prototype.hasOwnProperty.call(values || {}, key)) return values[key];
  return undefined;
};

const categoryGroup = category => {
  if (['stock_reconciliation','stock_carryover_difference'].includes(category)) return 'stock';
  if (['sales_amount_mismatch','missing_sales_amount','shift_sales_reconciliation'].includes(category)) return 'sales';
  if (category === 'delivery_return_ambiguous') return 'delivery';
  if (category === 'shift_not_present_in_source') return 'coverage';
  if (category === 'duplicate_product_in_shift') return 'duplicate';
  if (category === 'product_price_variance') return 'price';
  if (category.startsWith('unusual_')) return 'unusual';
  return 'general';
};

export function getFindingValuePresentation(finding) {
  const category = finding?.category || '';
  const kind = categoryGroup(category);
  const recorded = finding?.recordedValues || {};
  const calculated = finding?.calculatedValues || {};
  const quantityDiff = ['stock_reconciliation','stock_carryover_difference'].includes(category);
  const monetaryDiff = ['sales_amount_mismatch','shift_sales_reconciliation'].includes(category);
  const difference = isMissing(finding?.difference) ? 'Not recorded' : `${formatImportedSourceValue(finding.difference, monetaryDiff ? 'money' : 'quantity')}${quantityDiff ? ' pcs' : ''}`;
  let comparison = null;
  let verification = finding?.explanation || 'Review the source values and supporting records for this finding.';

  if (kind === 'stock') {
    const recordedEnding = category === 'stock_carryover_difference'
      ? recorded.morningBeginningQty
      : getFirst(recorded, ['endingQty','ending_qty']);
    const calculatedEnding = category === 'stock_carryover_difference'
      ? getFirst(calculated, ['expectedMorningBeginningQty','expected_morning_beginning_qty'])
      : getFirst(calculated, ['expectedEndingQty','calculatedEndingStock','expected_ending_qty']);
    comparison = { label: category === 'stock_carryover_difference' ? 'Carryover comparison' : 'Stock reconciliation', recordedLabel: category === 'stock_carryover_difference' ? 'Morning Beginning Stock' : 'Recorded Ending Stock', recorded: formatValue(category === 'stock_carryover_difference' ? 'morningBeginningQty' : 'endingQty', recordedEnding), calculatedLabel: category === 'stock_carryover_difference' ? 'Calculated Morning Beginning Stock' : 'Calculated Ending Stock', calculated: formatValue(category === 'stock_carryover_difference' ? 'expectedMorningBeginningQty' : 'expectedEndingQty', calculatedEnding), difference };
    if (!isMissing(recordedEnding) && !isMissing(calculatedEnding)) {
      verification = category === 'stock_carryover_difference'
        ? `The prior recorded close was ${formatValue('previousNightEndingQty', recorded.previousNightEndingQty)}, while the morning report records ${formatValue('morningBeginningQty', recordedEnding)}. Please verify overnight stock movement records.`
        : `The workbook records ${formatValue('endingQty', recordedEnding)} remaining units, but the calculated stock is ${formatValue('expectedEndingQty', calculatedEnding)}. Please verify the stock movement records.`;
    }
  } else if (kind === 'sales') {
    const recordedSales = getFirst(recorded, ['salesAmount','totalAmount','productSalesSubtotal','salesSubtotal']);
    const calculatedSales = getFirst(calculated, ['lineSales','calculatedProductSales']);
    const recordKey = category === 'shift_sales_reconciliation' ? 'productSalesSubtotal' : 'salesAmount';
    const calcKey = category === 'shift_sales_reconciliation' ? 'calculatedProductSales' : 'lineSales';
    comparison = { label: 'Sales comparison', recordedLabel: labelFor(recordKey), recorded: formatValue(recordKey, recordedSales), calculatedLabel: labelFor(calcKey), calculated: formatValue(calcKey, calculatedSales), difference };
    if (category === 'missing_sales_amount') {
      verification = isMissing(calculatedSales)
        ? 'The workbook does not record a sales amount. Please verify the cited source cell and shift totals.'
        : `The workbook has no recorded sales amount; calculated line sales are ${formatValue('lineSales', calculatedSales)} from quantity sold × unit price. Please verify the source amount and shift totals.`;
    } else if (!isMissing(recordedSales) && !isMissing(calculatedSales)) {
      verification = category === 'shift_sales_reconciliation' && finding.comparisonComplete === false
        ? `This partial recorded subtotal is ${formatValue(recordKey, recordedSales)} versus ${formatValue(calcKey, calculatedSales)} calculated sales. ${finding.missingAmountCount || 0} line amount(s) are missing, so verify those entries before drawing a conclusion.`
        : `The workbook records ${formatValue(recordKey, recordedSales)} in sales, while the calculated value is ${formatValue(calcKey, calculatedSales)}. Please verify the sales, quantity, and unit-price records.`;
    }
  } else if (kind === 'delivery') {
    comparison = { label: 'Delivery / return review', recordedLabel: 'Delivery / return quantity', recorded: formatValue('deliveryReturnQty', recorded.deliveryReturnQty), calculatedLabel: 'Calculated value', calculated: 'Not applicable', difference: 'Not applicable' };
    verification = 'The workbook does not identify whether this quantity was delivered out or returned in. Please verify the column meaning before interpreting stock movement.';
  } else if (kind === 'coverage') {
    comparison = { label: 'Shift coverage', recordedLabel: 'Shift present in workbook', recorded: formatValue('presentShift', recorded.presentShift), calculatedLabel: 'Expected coverage', calculated: finding.shiftType ? `${String(finding.shiftType).replace(/^./, c => c.toUpperCase())} shift report` : 'Not recorded', difference: 'Not applicable' };
    verification = finding.explanation || 'No source rows for this shift were found. Check the schedule and source workbook; no activity is assumed.';
  } else if (kind === 'duplicate') {
    comparison = { label: 'Repeated source entry', recordedLabel: 'Source row count', recorded: formatValue('sourceRowCount', recorded.sourceRowCount), calculatedLabel: 'Product names', calculated: formatValue('productNames', recorded.productNames), difference: 'Not applicable' };
    verification = 'The same product appears on multiple source rows. Please verify whether the entries are separate valid lines or duplicates.';
  } else if (kind === 'price') {
    comparison = { label: 'Price observations', recordedLabel: 'Observed Unit Prices', recorded: formatValue('observedUnitPrices', recorded.observedUnitPrices), calculatedLabel: 'Current catalog price', calculated: 'Not assessed by this finding', difference: 'Not applicable' };
    verification = 'Different unit prices appear in the workbook. Review the dated entries and confirm which price applies; this finding does not change catalog pricing.';
  } else if (kind === 'unusual') {
    const key = Object.keys(recorded).find(item => ['producedQty','quantitySold','produced_qty','quantity_sold'].includes(item));
    const calculatedKey = Object.keys(calculated).find(item => item === 'typicalUpperRange');
    comparison = { label: 'Quantity range comparison', recordedLabel: labelFor(key || 'quantitySold'), recorded: formatValue(key || 'quantitySold', recorded[key]), calculatedLabel: 'Typical Upper Range', calculated: formatValue(calculatedKey || 'typicalUpperRange', calculated[calculatedKey]), difference: 'Not applicable' };
    verification = 'This quantity is outside the workbook’s usual range for this product. Please compare it with the supporting production or sales records; it is a review flag, not a confirmed error.';
  } else {
    comparison = { label: 'Finding comparison', recordedLabel: 'Recorded value', recorded: Object.keys(recorded).length ? Object.entries(recorded).map(([key, value]) => `${labelFor(key)}: ${formatValue(key, value)}`).join(' · ') : 'Not recorded', calculatedLabel: 'Calculated value', calculated: Object.keys(calculated).length ? Object.entries(calculated).map(([key, value]) => `${labelFor(key)}: ${formatValue(key, value)}`).join(' · ') : 'Not recorded', difference };
  }

  const rowValues = Object.entries(recorded).filter(([key]) => !['endingQty','ending_qty','salesAmount','totalAmount','productSalesSubtotal','salesSubtotal','presentShift','sourceRowCount','productNames','observedUnitPrices'].includes(key));
  const extraRecorded = rowValues.filter(([key]) => !['sampleCount','missingAmountCount'].includes(key)).map(([key, value]) => ({ key, label: labelFor(key), value: formatValue(key, value) }));
  const extraCalculated = Object.entries(calculated).filter(([key]) => !['expectedEndingQty','calculatedEndingStock','expected_ending_qty','expectedMorningBeginningQty','lineSales','calculatedProductSales','typicalUpperRange'].includes(key)).map(([key, value]) => ({ key, label: labelFor(key), value: formatValue(key, value) }));
  return { category, kind, date: formatImportedSourceDate(finding?.businessDate), comparison, verification, difference, extraRecorded, extraCalculated };
}

export default function SpreadsheetFindingValues({ finding }) {
  const presentation = getFindingValuePresentation(finding);
  const raw = { recordedValues: finding?.recordedValues || {}, calculatedValues: finding?.calculatedValues || {}, difference: finding?.difference ?? null, estimatedValue: finding?.estimatedValue ?? null, category: finding?.category, severityReason: finding?.severityReason };
  return <div className="space-y-3">
    {presentation.comparison && <section className="rounded-md border bg-background p-3" aria-label={presentation.comparison.label}>
      <h5 className="mb-2 text-sm font-semibold">{presentation.comparison.label}</h5>
      <dl className="grid gap-2 sm:grid-cols-3"><div className="rounded bg-muted/50 p-2"><dt className="text-xs text-muted-foreground">{presentation.comparison.recordedLabel}</dt><dd className="mt-1 font-semibold tabular-nums">{presentation.comparison.recorded}</dd></div><div className="rounded border border-blue-200 bg-blue-50 p-2"><dt className="text-xs text-blue-800">{presentation.comparison.calculatedLabel}</dt><dd className="mt-1 font-semibold tabular-nums text-blue-950">{presentation.comparison.calculated}</dd></div><div className="rounded border border-amber-200 bg-amber-50 p-2"><dt className="text-xs text-amber-800">Difference</dt><dd className="mt-1 font-semibold tabular-nums text-amber-950">{presentation.difference}</dd></div></dl>
      <p className="mt-2 rounded bg-amber-50 p-2 text-sm text-amber-950">{presentation.verification}</p>
    </section>}
    {(presentation.extraRecorded.length > 0 || presentation.extraCalculated.length > 0) && <div className="grid gap-3 sm:grid-cols-2">
      {presentation.extraRecorded.length > 0 && <section className="rounded border bg-background p-3"><h5 className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Other recorded values</h5><dl className="grid grid-cols-2 gap-2 text-sm">{presentation.extraRecorded.map(item => <div key={item.key}><dt className="text-xs text-muted-foreground">{item.label}</dt><dd className="font-medium">{item.value}</dd></div>)}</dl></section>}
      {presentation.extraCalculated.length > 0 && <section className="rounded border border-blue-200 bg-blue-50/50 p-3"><h5 className="mb-2 text-xs font-semibold uppercase tracking-wide text-blue-800">Other calculated values</h5><dl className="grid grid-cols-2 gap-2 text-sm">{presentation.extraCalculated.map(item => <div key={item.key}><dt className="text-xs text-blue-800">{item.label}</dt><dd className="font-medium text-blue-950">{item.value}</dd></div>)}</dl></section>}
    </div>}
    <details className="rounded border bg-background px-3 py-2 text-xs"><summary className="cursor-pointer font-medium text-muted-foreground">Technical Details</summary><pre className="mt-2 max-h-64 overflow-auto whitespace-pre-wrap">{JSON.stringify(raw, null, 2)}</pre></details>
  </div>;
}
