import { Badge } from '@/components/ui/badge';
import { DashboardPanel } from '@/components/dashboard/DashboardPrimitives';

const php = new Intl.NumberFormat('en-PH', { style: 'currency', currency: 'PHP' });
const amount = value => Number.isFinite(Number(value)) ? php.format(Number(value)) : php.format(0);
const paymentLabels = {
  cash: 'Cash', gcash: 'GCash', maya: 'Maya', card: 'Card',
  bank_transfer: 'Bank transfer', other_non_cash: 'Other non-cash',
};

/** @param {{ financials?: Record<string, any>, reporting?: Record<string, any>, productSales?: Array<Record<string, any>>, categorySales?: Array<Record<string, any>>, title?: string, description?: string, showReportingCompleteness?: boolean }} props */
export default function ShiftSalesDetails({ financials = {}, reporting = {}, productSales = [], categorySales = [], title = 'Shift Totals', description, showReportingCompleteness = true }) {
  const scheduleConfigured = reporting.schedule_configured !== false;
  const reportingComplete = reporting.complete === true;
  const methods = financials.payment_method_totals || {};
  const provisionalMethods = financials.provisional_payment_method_totals || {};
  const methodEntries = Object.entries(methods).filter(([, value]) => Number(value) > 0);
  const metrics = [
    ['Morning shift sales', financials.morning_sales, financials.provisional_morning_sales, financials.morning_report_count],
    ['Night shift sales', financials.night_sales, financials.provisional_night_sales, financials.night_report_count],
    ['Recorded expenses', financials.recorded_expenses, financials.provisional_expenses, null],
    ['Sales less recorded expenses', financials.sales_less_recorded_expenses, null, null],
  ];
  const noReports = Number(financials.report_count) === 0;

  return <section className="grid grid-cols-1 gap-4 xl:grid-cols-2" aria-label="Recorded shift sales details">
    <DashboardPanel title={title} description={description || 'Saved shift reports are included before confirmation and marked provisional until confirmed.'}>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {metrics.map(([label, value, provisional, shiftReportCount]) => {
          const metricUnavailable = noReports || (shiftReportCount != null && Number(shiftReportCount) === 0);
          return <div key={label} className="rounded-lg border bg-background p-3">
          <p className="text-[11px] leading-4 text-muted-foreground">{label}</p>
          <p className={`mt-1 text-sm font-semibold ${metricUnavailable ? 'text-muted-foreground' : 'tabular-nums'}`}>{metricUnavailable ? 'No reports' : amount(value)}</p>
          {!metricUnavailable && Number(provisional) > 0 && <p className="mt-1 text-[11px] text-amber-700">{amount(provisional)} provisional</p>}
          {label === 'Sales less recorded expenses' && <p className="mt-1 text-[11px] text-muted-foreground">Not gross margin or net profit</p>}
          {label === 'Sales less recorded expenses' && (Number(financials.provisional_sales) > 0 || Number(financials.provisional_expenses) > 0) && <p className="mt-1 text-[11px] text-amber-700">Includes provisional sales or expenses</p>}
        </div>;
        })}
      </div>
      {showReportingCompleteness && <div className="mt-3 flex flex-wrap items-center gap-2 rounded-lg border p-3 text-xs">
        <span className="font-medium">Reporting completeness</span>
        <Badge variant="outline" className={reportingComplete ? 'border-emerald-200 bg-emerald-50 text-emerald-800' : 'border-amber-200 bg-amber-50 text-amber-900'}>{reportingComplete ? 'Complete' : 'Incomplete'}</Badge>
        {!scheduleConfigured && <span className="text-muted-foreground">Shift reporting schedule is not configured.</span>}
        {scheduleConfigured && !reportingComplete && <span className="text-muted-foreground">Expected shifts remain unreported or unconfirmed.</span>}
      </div>}
      {Number(financials.provisional_sales) > 0 && <p className="mt-3 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-950">
        {amount(financials.provisional_sales)} of recorded sales is provisional across {financials.provisional_report_count ?? 0} unconfirmed report(s).
      </p>}
    </DashboardPanel>

    <DashboardPanel title="Sales by Category" description="Product sale lines grouped by their saved catalog category">
      {categorySales.length ? <div className="divide-y">
        {categorySales.map(row => <div key={row.category} className="flex items-center justify-between gap-3 py-2 text-sm">
          <span className="min-w-0 truncate">{row.category}</span>
          <span className="shrink-0 text-right font-medium tabular-nums">{amount(row.sales)}{Number(row.provisional_sales) > 0 && <span className="block text-[11px] font-normal text-amber-700">{amount(row.provisional_sales)} provisional</span>}</span>
        </div>)}
      </div> : <p className="rounded-lg border border-dashed p-4 text-sm text-muted-foreground">No saved product categories are available for these shift reports.</p>}
    </DashboardPanel>

    <DashboardPanel title="Products Sold" description={`${financials.report_count ?? 0} persisted shift report(s) · ${financials.provisional_report_count ?? 0} unconfirmed`}>
      <p className="mb-3 text-xs text-muted-foreground">Total recorded quantity: <span className="font-semibold text-foreground">{financials.products_sold ?? 0}</span></p>
      {productSales.length ? <div className="max-h-[260px] overflow-y-auto overscroll-contain rounded-lg border">
        <div className="divide-y">
          {productSales.map((row, index) => <div key={row.product_id || `${row.product_name}-${index}`} className="flex items-center justify-between gap-3 px-3 py-2 text-sm">
            <div className="min-w-0"><p className="truncate font-medium">{row.product_name}</p><p className="text-xs text-muted-foreground">{row.category || 'Category unavailable'} · Qty {row.quantity_sold}</p></div>
            <div className="shrink-0 text-right"><p className="font-medium tabular-nums">{amount(row.sales)}</p>{Number(row.provisional_sales) > 0 && <p className="text-[11px] text-amber-700">{amount(row.provisional_sales)} provisional</p>}</div>
          </div>)}
        </div>
      </div> : <p className="rounded-lg border border-dashed p-4 text-sm text-muted-foreground">No persisted product sale lines are available.</p>}
    </DashboardPanel>

    <DashboardPanel title="Payment Methods" description="Recorded payment totals are shown separately from product sales lines">
      {financials.payment_methods_available && methodEntries.length ? <div className="divide-y">
        {methodEntries.map(([method, value]) => <div key={method} className="flex items-center justify-between gap-3 py-2 text-sm">
          <span>{paymentLabels[method] || method.replaceAll('_', ' ')}</span>
          <span className="text-right font-medium tabular-nums">{amount(value)}{Number(provisionalMethods[method]) > 0 && <span className="block text-[11px] font-normal text-amber-700">{amount(provisionalMethods[method])} provisional</span>}</span>
        </div>)}
      </div> : <p className="rounded-lg border border-dashed p-4 text-sm text-muted-foreground">Payment method totals were not recorded on these reports.</p>}
    </DashboardPanel>
  </section>;
}
