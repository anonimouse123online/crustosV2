import { format } from 'date-fns';

const fields = [
  { key: 'beginningQty', label: 'Beginning Stock', group: 'stock', kind: 'quantity', aliases: ['beginning_qty', 'beginning_balance', 'opening_stock'] },
  { key: 'producedQty', label: 'Newly Produced', group: 'stock', kind: 'quantity', aliases: ['produced_qty', 'newly_produced'] },
  { key: 'pullOutQty', label: 'Pull-outs', group: 'stock', kind: 'quantity', aliases: ['pull_out_qty', 'pullouts'] },
  { key: 'deliveryOutQty', label: 'Deliveries Out', group: 'stock', kind: 'quantity', aliases: ['delivery_out_qty', 'delivery_qty'] },
  { key: 'returnsInQty', label: 'Returns In', group: 'stock', kind: 'quantity', aliases: ['returns_in_qty', 'return_qty'] },
  { key: 'endingQty', label: 'Ending Stock', group: 'stock', kind: 'quantity', aliases: ['ending_qty', 'ending_balance'] },
  { key: 'quantitySold', label: 'Quantity Sold', group: 'sales', kind: 'quantity', aliases: ['quantity_sold'] },
  { key: 'unitPrice', label: 'Unit Price', group: 'sales', kind: 'money', aliases: ['unit_price'] },
  { key: 'totalAmount', label: 'Total Sales', group: 'sales', kind: 'money', aliases: ['total_amount', 'line_total'] },
  { key: 'kg', label: 'Weight (KG)', group: 'sales', kind: 'weight', aliases: ['weight_kg', 'weight'] },
];

const own = (object, key) => Object.prototype.hasOwnProperty.call(object || {}, key);
const aliasesFor = field => [field.key, ...field.aliases];
const findValue = (object, field) => {
  const key = aliasesFor(field).find(alias => own(object, alias));
  return key === undefined ? { found: false, value: undefined } : { found: true, value: object[key] };
};
const correctionFor = (corrections, field) => {
  for (const key of aliasesFor(field)) if (own(corrections, key)) return corrections[key];
  return undefined;
};

export function formatImportedSourceValue(value, kind = 'text') {
  if (value === null || value === undefined || value === '') return 'Not recorded';
  if (kind === 'money') return new Intl.NumberFormat('en-PH', { style: 'currency', currency: 'PHP' }).format(Number(value));
  if (kind === 'quantity' || kind === 'weight') {
    const numeric = Number(value);
    if (!Number.isFinite(numeric)) return String(value);
    return new Intl.NumberFormat('en-PH', { maximumFractionDigits: kind === 'weight' ? 3 : 2 }).format(numeric);
  }
  return String(value);
}

export function formatImportedSourceDate(value) {
  if (!value) return 'Not recorded';
  const match = String(value).match(/^(\d{4})-(\d{2})-(\d{2})/);
  const date = match ? new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3])) : new Date(value);
  return Number.isNaN(date.getTime()) ? String(value) : format(date, 'MMM d, yyyy');
}

export function getImportedSourceDisplay(row) {
  const original = row?.originalValues || row?.original_values || {};
  const corrections = row?.corrections || {};
  const source = fields.map(field => {
    const originalValue = findValue(original, field);
    const correction = correctionFor(corrections, field);
    const rowValue = findValue(row, field);
    const value = originalValue.found ? originalValue.value : correction && own(correction, 'original') ? correction.original : Object.keys(original).length ? undefined : rowValue.value;
    return { ...field, value, found: originalValue.found || Boolean(correction && own(correction, 'original')) || rowValue.found };
  });

  const delivery = findValue(original, { key: 'deliveryReturnQty', aliases: ['delivery_return_qty', 'delivery_return'], kind: 'quantity' });
  const deliveryCurrent = findValue(row, { key: 'deliveryReturnQty', aliases: ['delivery_return_qty', 'delivery_return'], kind: 'quantity' });
  const disposition = row.deliveryReturnDisposition || row.delivery_return_disposition;
  const deliveryValue = delivery.found ? delivery.value : Object.keys(original).length ? undefined : deliveryCurrent.value;
  if (deliveryValue !== null && deliveryValue !== undefined && deliveryValue !== '') {
    const target = disposition === 'returns_in' ? 'returnsInQty' : disposition === 'delivery_out' ? 'deliveryOutQty' : null;
    if (target) source.find(item => item.key === target).value = deliveryValue;
    else source.push({ key: 'deliveryReturnQty', label: 'Delivery / return (not classified)', group: 'stock', kind: 'quantity', aliases: [], value: deliveryValue, found: true });
  }

  const formulas = original.formulas || row.formulas || {};
  return {
    productName: row.productName ?? row.product_name ?? 'Product name not recorded',
    sheet: row.sourceSheet ?? row.source_sheet ?? row.sheet ?? 'Worksheet unavailable',
    sourceRow: row.sourceRow ?? row.source_row ?? 'Not recorded',
    date: formatImportedSourceDate(row.businessDate ?? row.business_date ?? findValue(original, { key: 'businessDate', aliases: ['business_date'] }).value),
    shift: row.shiftType ?? row.shift_type ?? 'Not recorded',
    sourceCells: row.sourceCells ?? row.source_cells ?? {},
    sourceFormats: row.sourceFormats ?? row.source_formats ?? {},
    values: source,
    corrections: Object.entries(corrections).filter(([key]) => key !== 'formulas').map(([key, correction]) => {
      const field = fields.find(item => aliasesFor(item).includes(key));
      const label = field?.label || key.replaceAll('_', ' ').replace(/([a-z])([A-Z])/g, '$1 $2').replace(/^./, char => char.toUpperCase());
      const kind = field?.kind || 'text';
      return { key, label, original: formatImportedSourceValue(correction?.original, kind), corrected: formatImportedSourceValue(correction?.corrected, kind) };
    }),
    formulas,
    hasFormulas: Boolean(formulas && Object.keys(formulas).length),
  };
}

const groupLabels = { stock: 'Stock Movement', sales: 'Sales' };

export default function ImportedSourceRowDetails({ row }) {
  const display = getImportedSourceDisplay(row);
  /** @type {[string, typeof display.values][]} */
  const grouped = ['stock', 'sales'].map(group => [group, display.values.filter(item => item.group === group)]);
  return <details className="rounded-md border bg-background">
    <summary className="flex cursor-pointer flex-wrap items-center justify-between gap-2 p-3 text-sm">
      <span className="font-semibold">{display.productName}</span>
      <span className="text-xs text-muted-foreground">{display.sheet} · row {display.sourceRow}{display.corrections.length ? ` · ${display.corrections.length} correction${display.corrections.length === 1 ? '' : 's'}` : ''}</span>
    </summary>
    <div className="space-y-3 border-t p-3">
      <h4 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Original Values</h4>
      <div className="grid gap-3 md:grid-cols-2">{grouped.map(([group, items]) => <section key={group} aria-label={groupLabels[group]} className="rounded border p-3">
        <h4 className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">{groupLabels[group]}</h4>
        <dl className="grid grid-cols-2 gap-x-3 gap-y-2 text-sm">{items.map(item => <div key={item.key} className="flex flex-col"><dt className="text-xs text-muted-foreground">{item.label}</dt><dd className={`font-medium tabular-nums ${Number(item.value) < 0 ? 'text-destructive' : ''}`}>{formatImportedSourceValue(item.value, item.kind)}</dd></div>)}</dl>
      </section>)}</div>
      <section className="rounded border p-3" aria-label="Source information">
        <h4 className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Source Information</h4>
        <dl className="grid grid-cols-2 gap-x-3 gap-y-2 text-sm sm:grid-cols-4"><div><dt className="text-xs text-muted-foreground">Date</dt><dd>{display.date}</dd></div><div><dt className="text-xs text-muted-foreground">Shift</dt><dd className="capitalize">{display.shift}</dd></div><div><dt className="text-xs text-muted-foreground">Worksheet</dt><dd>{display.sheet}</dd></div><div><dt className="text-xs text-muted-foreground">Source row</dt><dd>{display.sourceRow}</dd></div></dl>
        <details className="mt-2 text-xs"><summary className="cursor-pointer text-muted-foreground">View source metadata</summary><pre className="mt-2 overflow-auto whitespace-pre-wrap rounded bg-muted p-2">{JSON.stringify({ sourceCells: display.sourceCells, sourceFormats: display.sourceFormats }, null, 2)}</pre></details>
      </section>
      {display.corrections.length ? <section className="overflow-x-auto rounded border border-amber-300 bg-amber-50 p-3" aria-label="Corrections"><h4 className="mb-2 text-xs font-semibold uppercase tracking-wide text-amber-900">Corrections</h4><table className="w-full min-w-[28rem] text-sm"><thead><tr className="text-left"><th className="p-1">Field Name</th><th className="p-1">Original Value</th><th className="p-1">Corrected Value</th></tr></thead><tbody>{display.corrections.map(item => <tr key={item.key} className="border-t border-amber-200"><td className="p-1 font-medium">{item.label}</td><td className="p-1 text-muted-foreground line-through">{item.original}</td><td className="p-1 font-semibold text-amber-950">{item.corrected}</td></tr>)}</tbody></table></section> : <p className="rounded border bg-muted/40 px-3 py-2 text-xs text-muted-foreground">No corrections</p>}
      {display.hasFormulas && <details className="text-xs"><summary className="cursor-pointer text-muted-foreground">View source formulas</summary><div className="my-2 space-y-1 rounded border bg-muted/40 p-2"><p>Quantity Sold = Available Stock - Ending Stock</p><p>Total Sales = Quantity Sold × Unit Price</p><pre className="mt-2 overflow-auto whitespace-pre-wrap">{JSON.stringify(display.formulas, null, 2)}</pre></div></details>}
    </div>
  </details>;
}
