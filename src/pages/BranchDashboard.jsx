import { Link, useParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { api } from '@/api/client';
import { useAuth } from '@/lib/AuthContext';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { AlertTriangle, ArrowLeft, Factory, Package, ShoppingBag, Wallet, TrendingUp, Sun, Moon } from 'lucide-react';
import { DashboardChartCard, DashboardKpi, DashboardPageHeader, DashboardPanel, ModuleMetric } from '@/components/dashboard/DashboardPrimitives';
import ShiftSalesDetails from '@/components/dashboard/ShiftSalesDetails';
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';

const php = new Intl.NumberFormat('en-PH', { style: 'currency', currency: 'PHP' });
const quantityFormatter = new Intl.NumberFormat(undefined, { maximumFractionDigits: 2 });
const issueBusinessDateFormatter = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeZone: 'UTC' });
const issueImportedAtFormatter = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' });

function PendingImportSummary({ query, offset, onOffsetChange, readOnlyOversight }) {
  const imports = Array.isArray(query.data?.imports) ? query.data.imports : [];
  const formatQuantity = value => value == null ? '—' : quantityFormatter.format(Number(value));
  const reviewUrl = jobId => `/shift-reports?importJobId=${encodeURIComponent(jobId)}${readOnlyOversight ? '&readOnly=1' : ''}`;

  return <section aria-label="Pending spreadsheet imports" className="rounded-xl border border-amber-300 bg-amber-50/70 p-5 shadow-sm">
    <header className="mb-4">
      <h2 className="text-base font-semibold">Pending Spreadsheet Imports</h2>
      <p className="mt-1 text-sm text-amber-950">Source values are waiting for review. Pending review does not create catalog products or change approved sales, current inventory, POS, or forecasts. Saved corrections retain the original workbook values and reviewer audit history.</p>
    </header>
    {query.data && !query.isError && <div className="mb-3 grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-5">
      {[
        ['Pending-review rows', query.data.pending_review_rows],
        ['Unresolved investigation findings', query.data.unresolved_findings],
        ['Sales or stock discrepancy rows', query.data.discrepancy_rows],
        ['Pending imports', query.data.total],
        ['Reported source sales', php.format(Number(query.data.reported_sales || 0))],
      ].map(([label, value]) => <div key={label} className="rounded border bg-white p-2"><p className="text-xs text-muted-foreground">{label}</p><p className="mt-1 text-sm font-semibold tabular-nums">{value ?? '—'}</p></div>)}
    </div>}
    {query.isError ? <div role="alert" className="rounded border border-amber-400 bg-white p-3 text-sm">Pending imports could not be loaded. Counts are not being treated as zero.<Button className="ml-2" size="sm" variant="outline" onClick={() => query.refetch()}>Retry</Button></div>
      : query.isLoading && !query.data ? <p role="status" className="text-sm text-muted-foreground">Loading pending imports…</p>
      : imports.length === 0 ? <p className="rounded border bg-white p-3 text-sm text-muted-foreground">No staged imports are waiting for owner review.</p>
      : <div className="space-y-3">{imports.map(job => {
        const range = job.date_range;
        const dateRange = range?.from ? `${range.from}${range.to && range.to !== range.from ? ` to ${range.to}` : ''}` : 'Date range unavailable';
        const shifts = Array.isArray(job.shifts) ? job.shifts : [];
        const productLines = Array.isArray(job.product_lines) ? job.product_lines : [];
        const lineCount = Number(job.product_line_count || job.source_row_count || 0);
        return <article key={job.id} className="rounded-lg border bg-white p-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
            <div className="min-w-0">
              <h3 className="break-words font-semibold">{job.source_file_name || 'Imported workbook'}</h3>
              <p className="mt-1 text-xs text-muted-foreground">Dates {dateRange} · Imported {job.imported_at ? issueImportedAtFormatter.format(new Date(job.imported_at)) : 'date unavailable'} · {String(job.status || 'review').replaceAll('_', ' ')}</p>
            </div>
            <Button asChild size="sm" variant={readOnlyOversight ? 'outline' : 'default'} className="shrink-0">
              <Link to={reviewUrl(job.id)}>{readOnlyOversight ? 'View staged rows (read-only)' : 'Review staged rows and product mappings'}</Link>
            </Button>
          </div>
          <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-5">
            {[
              ['Source rows', job.source_row_count],
              ['Pending-review rows', job.pending_review_row_count],
              ['Sales or stock discrepancy rows', job.discrepancy_row_count],
              ['Unresolved investigation findings', job.unresolved_finding_count],
              ['Reported source sales', php.format(Number(job.reported_sales || 0))],
            ].map(([label, value]) => <div key={label} className="rounded border bg-amber-50/50 p-2"><p className="text-xs text-muted-foreground">{label}</p><p className="mt-1 text-sm font-semibold tabular-nums">{value ?? '—'}</p></div>)}
          </div>
          <div className="mt-3">
            <h4 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Shifts in this import</h4>
            {shifts.length ? <ul className="mt-1 flex flex-wrap gap-2">{shifts.map((shift, index) => <li key={`${shift.business_date}:${shift.shift_type}:${index}`} className="rounded border bg-white px-2 py-1 text-xs">
              {shift.business_date || 'Date unavailable'} · {shift.shift_type === 'morning' ? 'AM' : shift.shift_type === 'night' ? 'PM' : 'Shift unavailable'} · {shift.row_count} source rows · {php.format(Number(shift.reported_sales || 0))}
            </li>)}</ul> : <p className="mt-1 text-xs text-muted-foreground">Shift details are unavailable.</p>}
          </div>
          <div className="mt-3">
            <h4 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Source product rows</h4>
            {productLines.length ? <div className="mt-1 overflow-auto rounded border">
              <table className="w-full min-w-[620px] text-xs"><thead className="bg-muted/70"><tr className="text-left text-muted-foreground"><th className="px-2 py-2">Product from workbook</th><th className="px-2 py-2">Date / shift</th><th className="px-2 py-2">Ending stock</th><th className="px-2 py-2">Quantity sold</th><th className="px-2 py-2">Reported sales</th><th className="px-2 py-2">Review</th></tr></thead>
                <tbody>{productLines.map((line, index) => <tr key={`${line.source_sheet || ''}:${line.business_date || ''}:${line.product_name || ''}:${index}`} className="border-t">
                  <td className="px-2 py-2 font-medium">{line.product_name || 'Product name missing'}{line.source_sheet ? <span className="ml-1 text-muted-foreground">· {line.source_sheet}</span> : null}</td>
                  <td className="px-2 py-2">{line.business_date || '—'} · {line.shift_type === 'morning' ? 'AM' : line.shift_type === 'night' ? 'PM' : '—'}</td>
                  <td className="px-2 py-2 tabular-nums">{formatQuantity(line.ending_qty)}</td>
                  <td className="px-2 py-2 tabular-nums">{formatQuantity(line.quantity_sold)}</td>
                  <td className="px-2 py-2 tabular-nums">{line.total_amount == null ? '—' : php.format(Number(line.total_amount))}</td>
                  <td className="px-2 py-2">{line.pending_review ? 'Pending review' : line.discrepancy ? 'Discrepancy' : 'Staged'}</td>
                </tr>)}</tbody>
              </table>
            </div> : <p className="mt-1 text-xs text-muted-foreground">No source product lines are available.</p>}
            {lineCount > productLines.length && <p className="mt-1 text-xs text-muted-foreground">Showing {productLines.length} of {lineCount} source product rows. Open the staged review to see and edit every row.</p>}
          </div>
        </article>;
      })}</div>}
    {query.data?.total > 0 && <div className="mt-3 flex items-center justify-between gap-3 border-t border-amber-200 pt-3 text-xs text-muted-foreground">
      <span>Showing {offset + 1}–{Math.min(offset + imports.length, query.data.total)} of {query.data.total} pending imports</span>
      <div className="flex gap-2"><Button size="sm" variant="outline" onClick={() => onOffsetChange(value => Math.max(0, value - 20))} disabled={offset === 0 || query.isFetching}>Previous</Button><Button size="sm" variant="outline" onClick={() => onOffsetChange(value => value + 20)} disabled={!query.data.has_more || query.isFetching}>Next</Button></div>
    </div>}
  </section>;
}

/** @param {{branchId?: string}} [props] */
export default function BranchDashboard({ branchId: branchIdProp } = {}) {
  const params = useParams();
  const { user } = useAuth();
  const queryClient = useQueryClient();
  // A route branch is the bakery being viewed, independent of the user's operational bakery.
  const branchId = branchIdProp || params.branchId || user?.operational_branch_id || '';
  const [rangeFrom, setRangeFrom] = useState('');
  const [rangeTo, setRangeTo] = useState('');
  const [chartGranularity, setChartGranularity] = useState('monthly');
  const [investigationOffset, setInvestigationOffset] = useState(0);
  const [pendingImportOffset, setPendingImportOffset] = useState(0);
  const [acknowledging, setAcknowledging] = useState(false);
  const [acknowledgmentError, setAcknowledgmentError] = useState('');
  const { data, isLoading, isError, refetch, isFetching } = useQuery({ queryKey: ['branch-dashboard', branchId, rangeFrom, rangeTo, chartGranularity], queryFn: () => api.dashboard.branch(branchId, { from: rangeFrom, to: rangeTo, granularity: chartGranularity }), enabled: Boolean(branchId), retry: false });
  const canViewPendingImports = ['admin','owner'].includes(user?.role);
  const pendingImportsQuery = useQuery({ queryKey: ['branch-pending-imports', branchId, pendingImportOffset], queryFn: () => api.dashboard.branchPendingImports(branchId, { offset: pendingImportOffset, limit: 20 }), enabled: Boolean(branchId) && canViewPendingImports, retry: false, refetchOnMount: 'always', refetchOnWindowFocus: true });
  const investigationSummaryQuery = useQuery({ queryKey: ['branch-investigation-summary', branchId], queryFn: () => api.dashboard.branchInvestigationSummary(branchId), enabled: Boolean(branchId), retry: false });
  const investigationsQuery = useQuery({ queryKey: ['branch-investigations', branchId, investigationOffset], queryFn: () => api.dashboard.branchInvestigations(branchId, { offset: investigationOffset, limit: 20, kind: 'findings' }), enabled: Boolean(branchId), retry: false });
  useEffect(() => { setInvestigationOffset(0); setPendingImportOffset(0); }, [branchId]);
  const refreshDashboard = async () => {
    await Promise.all([refetch(), investigationSummaryQuery.refetch(), investigationsQuery.refetch(), ...(canViewPendingImports ? [pendingImportsQuery.refetch()] : [])]);
  };
  const dashboardRefreshing = isFetching || investigationSummaryQuery.isFetching || investigationsQuery.isFetching || (canViewPendingImports && pendingImportsQuery.isFetching);
  if (!branchId) return <div role="alert" className="p-5 text-sm text-muted-foreground md:p-6">No bakery was specified for this dashboard.</div>;
  if (isLoading && !data) return <div className="p-5 text-sm text-muted-foreground md:p-6">Loading branch operations…</div>;
  if (isError && !data) return <div className="p-5 md:p-6"><DashboardPanel title="Branch dashboard unavailable"><p className="text-sm text-muted-foreground">This account may not be authorized for this branch, or branch data could not be loaded.</p><Button className="mt-4" variant="outline" onClick={() => refetch()}>Retry</Button></DashboardPanel></div>;

  if (!data || !data.branch || typeof data.branch !== 'object') return <div className="p-5 md:p-6"><DashboardPanel title="Branch dashboard unavailable"><p className="text-sm text-muted-foreground">The server did not return branch details for this bakery.</p><Button className="mt-4" variant="outline" onClick={() => refetch()}>Retry</Button></DashboardPanel></div>;
  const branch = data.branch;
  const investigationIssues = Array.isArray(investigationsQuery.data?.issues) ? investigationsQuery.data.issues.slice(0, 20) : [];
  const investigationSummary = investigationSummaryQuery.data;
  const investigationDataAvailable = ['total_unresolved','high_severity','medium_severity','low_severity','acknowledged_unresolved'].every(key => Number.isFinite(investigationSummary?.[key]));
  const unacknowledgedJobIds = Array.isArray(investigationSummary?.unacknowledged_job_ids) ? investigationSummary.unacknowledged_job_ids : [];
  const readOnlyOversight = user?.role === 'admin' && branch.id !== user?.operational_branch_id;
  const firstInvestigation = investigationIssues[0];
  const firstSourceRowId = firstInvestigation?.source?.source_row_id;
  const investigationWorkflowUrl = firstInvestigation
    ? `/shift-reports?importJobId=${encodeURIComponent(firstInvestigation.job_id)}${firstInvestigation.finding_id ? `&findingId=${encodeURIComponent(firstInvestigation.finding_id)}` : firstSourceRowId ? `&sourceRowId=${encodeURIComponent(firstSourceRowId)}` : ''}${readOnlyOversight ? '&readOnly=1' : ''}`
    : '/shift-reports';
  const acknowledgeAll = async () => {
    if (!investigationDataAvailable) return;
    const counts = investigationSummary;
    if (!window.confirm(`Acknowledge all ${counts.total_unresolved} unresolved findings for this branch?\n\nHigh: ${counts.high_severity}\nMedium: ${counts.medium_severity}\nLow: ${counts.low_severity}\n\nAcknowledgment does not resolve findings.`)) return;
    setAcknowledging(true); setAcknowledgmentError('');
    const results = await Promise.allSettled(unacknowledgedJobIds.map(jobId => api.spreadsheetImport.acknowledgeAllFindings(jobId)));
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['branch-dashboard', branchId] }),
      queryClient.invalidateQueries({ queryKey: ['branch-investigation-summary', branchId] }),
      queryClient.invalidateQueries({ queryKey: ['branch-investigations', branchId] }),
    ]);
    if (results.some(result => result.status === 'rejected')) setAcknowledgmentError('Some findings could not be acknowledged. Refresh and try again.');
    setAcknowledging(false);
  };
  const totals = data.totals && typeof data.totals === 'object' ? data.totals : {};
  const staff = Array.isArray(data.staff) ? data.staff.filter(Boolean) : [];
  const production = Array.isArray(data.production) ? data.production.filter(Boolean) : [];
  const purchases = Array.isArray(data.purchases) ? data.purchases.filter(Boolean) : [];
  const inventory = data.inventory && typeof data.inventory === 'object' ? data.inventory : {};
  const shiftReporting = data.shift_reporting && typeof data.shift_reporting === 'object' ? data.shift_reporting : {};
  const shiftFinancials = shiftReporting.financials && typeof shiftReporting.financials === 'object' ? shiftReporting.financials : {};
  const periodReporting = shiftReporting.period_reporting && typeof shiftReporting.period_reporting === 'object' ? shiftReporting.period_reporting : {};
  const periodFinancials = periodReporting.financials && typeof periodReporting.financials === 'object' ? periodReporting.financials : shiftFinancials;
  const displayedFinancials = { ...periodFinancials, products_sold: periodReporting.products_sold ?? periodFinancials.products_sold };
  const trendSource = Array.isArray(periodReporting.sales_trend) ? periodReporting.sales_trend : (Array.isArray(shiftReporting.weekly_sales_trend) ? shiftReporting.weekly_sales_trend : []);
  const salesChartData = trendSource.filter(point => point && typeof point === 'object').map(point => {
    const recordedSales = Number(point.recorded_sales);
    const provisionalSales = Number(point.provisional_sales ?? 0);
    return {
      ...point,
      recorded_sales_chart: Number(point.report_count) > 0 ? recordedSales : null,
      confirmed_sales_chart: Number.isFinite(Number(point.confirmed_sales)) ? Number(point.confirmed_sales) : recordedSales - provisionalSales,
      provisional_sales_chart: provisionalSales,
    };
  });
  const selectedImportedReports = periodReporting.imported_reports && typeof periodReporting.imported_reports === 'object' ? periodReporting.imported_reports : null;
  const selectedImportedFinancials = selectedImportedReports?.financials || {};
  const persistedReportCount = Number(periodFinancials.report_count || 0);
  const hasPersistedReports = persistedReportCount > 0;
  const salesAvailable = periodFinancials.recorded_sales != null && hasPersistedReports;
  const morningReportCount = Number(periodFinancials.morning_report_count || 0);
  const nightReportCount = Number(periodFinancials.night_report_count || 0);
  const periodLabel = rangeFrom || rangeTo
    ? `${rangeFrom || 'First available date'} to ${rangeTo || periodReporting.business_date_to || 'today'}`
    : 'All recorded history';
  const shiftSalesChartData = [
    { shift: 'Morning', report_count: morningReportCount, confirmed_sales: Number(periodFinancials.morning_sales || 0) - Number(periodFinancials.provisional_morning_sales || 0), provisional_sales: Number(periodFinancials.provisional_morning_sales || 0) },
    { shift: 'Night', report_count: nightReportCount, confirmed_sales: Number(periodFinancials.night_sales || 0) - Number(periodFinancials.provisional_night_sales || 0), provisional_sales: Number(periodFinancials.provisional_night_sales || 0) },
  ].filter(row => row.report_count > 0);
  const activeProduction = totals.in_progress_production;
  const inventoryItems = Array.isArray(inventory.items) ? inventory.items.filter(Boolean) : [];
  const shiftAlerts = Array.isArray(shiftReporting.alerts) ? shiftReporting.alerts.filter(Boolean) : [];
  const stockAlerts = inventoryItems.filter(item => ['low_stock','out_of_stock'].includes(item.stock_status));
  const pendingProduction = production.filter(order => order && ['draft','scheduled'].includes(order.status));
  const pendingProductionCount = totals.pending_production ?? pendingProduction.length;

  return <main className="space-y-5 p-5 md:p-6">
    {branch.code?.startsWith('CRUSTOS-DEMO-V1-') && <div className="rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-950">Demo data · operational figures on this branch are fictional sample records.</div>}
    <DashboardPageHeader title="Branch Dashboard" subtitle={`${branch.name} · Operational overview · ${new Intl.DateTimeFormat(undefined, { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' }).format(new Date())}`} action={<>
      {readOnlyOversight && <Button variant="outline" size="sm" asChild><Link to="/branches"><ArrowLeft className="mr-2 h-4 w-4" />All branches</Link></Button>}
      <Badge variant="outline" className={branch.status === 'active' ? 'border-emerald-200 bg-emerald-50 text-emerald-800' : ''}>{branch.status}</Badge>
      <Button variant="outline" size="sm" onClick={refreshDashboard} disabled={dashboardRefreshing}>Refresh</Button>
    </>} />
    {user?.role === 'admin' && branch.id !== user?.operational_branch_id && <div role="status" className="rounded-lg border border-blue-200 bg-blue-50 px-4 py-3 text-sm text-blue-950">Read-only branch oversight. Operational actions remain scoped to your assigned bakery.</div>}
    <p className="-mt-3 text-xs text-muted-foreground">{branch.code}{branch.address ? ` · ${branch.address}` : ''}{branch.owner?.full_name ? ` · Owner: ${branch.owner.full_name}` : ' · Owner not assigned'}</p>

    <section className="space-y-3" aria-label="Financial dashboard">
      <header className="flex flex-col gap-3 rounded-xl border bg-white p-4 shadow-sm sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h2 className="text-base font-semibold">Financial Dashboard</h2>
          <p className="mt-1 text-xs text-muted-foreground">{periodLabel} · persisted shift reports only · imported reports are included once</p>
        </div>
        <div className="grid grid-cols-2 gap-2 sm:flex sm:items-end">
          <label className="text-xs text-muted-foreground">From
            <input aria-label="Financial range start" className="mt-1 block h-9 w-full rounded-md border bg-background px-2 text-sm text-foreground" type="date" max={rangeTo || undefined} value={rangeFrom} onChange={event => setRangeFrom(event.target.value)} />
          </label>
          <label className="text-xs text-muted-foreground">To
            <input aria-label="Financial range end" className="mt-1 block h-9 w-full rounded-md border bg-background px-2 text-sm text-foreground" type="date" min={rangeFrom || undefined} value={rangeTo} onChange={event => setRangeTo(event.target.value)} />
          </label>
        </div>
      </header>

      <section className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-5" aria-label="Financial totals">
        <DashboardKpi title="Total Sales" value={salesAvailable ? php.format(Number(periodFinancials.recorded_sales)) : 'No reports'} detail={salesAvailable ? `${php.format(Number(periodFinancials.confirmed_sales || 0))} confirmed · ${php.format(Number(periodFinancials.provisional_sales || 0))} provisional` : 'No persisted shift reports are available for this date range.'} icon={ShoppingBag} unavailable={!salesAvailable} />
        <DashboardKpi title="Total Expenses" value={!hasPersistedReports || periodFinancials.recorded_expenses == null ? 'No reports' : php.format(Number(periodFinancials.recorded_expenses))} detail={!hasPersistedReports ? 'No persisted shift reports in this date range.' : `${php.format(Number(periodFinancials.recorded_expenses) - Number(periodFinancials.provisional_expenses || 0))} confirmed · ${php.format(Number(periodFinancials.provisional_expenses || 0))} provisional`} icon={Wallet} unavailable={!hasPersistedReports || periodFinancials.recorded_expenses == null} />
        <DashboardKpi title="Sales Less Expenses" value={!hasPersistedReports || periodFinancials.sales_less_recorded_expenses == null ? 'No reports' : php.format(Number(periodFinancials.sales_less_recorded_expenses))} detail="Recorded sales less recorded expenses; not net profit" icon={TrendingUp} unavailable={!hasPersistedReports || periodFinancials.sales_less_recorded_expenses == null} />
        <DashboardKpi title="Morning Shift Sales" value={morningReportCount === 0 ? 'No reports' : php.format(Number(periodFinancials.morning_sales))} detail={morningReportCount === 0 ? 'No morning reports in this date range.' : `${php.format(Number(periodFinancials.morning_sales) - Number(periodFinancials.provisional_morning_sales || 0))} confirmed · ${php.format(Number(periodFinancials.provisional_morning_sales || 0))} provisional`} icon={Sun} unavailable={morningReportCount === 0 || periodFinancials.morning_sales == null} />
        <DashboardKpi title="Night Shift Sales" value={nightReportCount === 0 ? 'No reports' : php.format(Number(periodFinancials.night_sales))} detail={nightReportCount === 0 ? 'No night reports in this date range.' : `${php.format(Number(periodFinancials.night_sales) - Number(periodFinancials.provisional_night_sales || 0))} confirmed · ${php.format(Number(periodFinancials.provisional_night_sales || 0))} provisional`} icon={Moon} unavailable={nightReportCount === 0 || periodFinancials.night_sales == null} />
      </section>

      <section className="grid grid-cols-1 gap-4 xl:grid-cols-2" aria-label="Sales performance and shift comparison">
        <DashboardChartCard title="Sales Performance" description={`Recorded sales grouped ${chartGranularity} · confirmed and provisional are shown separately · ${periodLabel}`} emptyMessage="No persisted shift reports are available for this date range.">
          <div className="mb-3 flex flex-wrap gap-1" role="group" aria-label="Sales chart interval">
            {['daily', 'weekly', 'monthly'].map(interval => <Button key={interval} type="button" size="sm" variant={chartGranularity === interval ? 'default' : 'outline'} aria-pressed={chartGranularity === interval} onClick={() => setChartGranularity(interval)}>{interval[0].toUpperCase() + interval.slice(1)}</Button>)}
          </div>
          {salesChartData.some(point => Number(point.report_count) > 0) ? <ResponsiveContainer width="100%" height={260}><BarChart data={salesChartData}><CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" /><XAxis dataKey="business_date" tick={{ fontSize: 10 }} tickFormatter={value => chartGranularity === 'monthly' ? value.slice(0, 7) : value.slice(5)} /><YAxis tick={{ fontSize: 10 }} /><Tooltip formatter={(value, name) => [php.format(Number(value) || 0), name]} labelFormatter={(value, rows) => `${value}${Number(rows?.[0]?.payload?.provisional_report_count) > 0 ? ` · ${rows[0].payload.provisional_report_count} unconfirmed report(s)` : ''}`} /><Legend /><Bar dataKey="confirmed_sales_chart" name="Confirmed sales" stackId="sales" fill="hsl(25,90%,48%)" /><Bar dataKey="provisional_sales_chart" name="Provisional sales" stackId="sales" fill="hsl(42,92%,60%)" radius={[3, 3, 0, 0]} /></BarChart></ResponsiveContainer> : <div className="flex h-[210px] items-center justify-center rounded-lg border border-dashed bg-muted/20 px-5 text-center text-sm text-muted-foreground">No persisted shift reports are available for this date range.</div>}
        </DashboardChartCard>
        <DashboardChartCard title="Morning vs. Night Sales" description="The same selected period, split by shift and confirmation status." emptyMessage="No persisted shift reports are available for this date range.">
          {shiftSalesChartData.length > 0 ? <ResponsiveContainer width="100%" height={260}><BarChart data={shiftSalesChartData}><CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" /><XAxis dataKey="shift" tick={{ fontSize: 11 }} /><YAxis tick={{ fontSize: 10 }} /><Tooltip formatter={(value, name) => [php.format(Number(value) || 0), name]} /><Legend /><Bar dataKey="confirmed_sales" name="Confirmed sales" stackId="sales" fill="hsl(25,90%,48%)" /><Bar dataKey="provisional_sales" name="Provisional sales" stackId="sales" fill="hsl(42,92%,60%)" radius={[3, 3, 0, 0]} /></BarChart></ResponsiveContainer> : <div className="flex h-[210px] items-center justify-center rounded-lg border border-dashed bg-muted/20 px-5 text-center text-sm text-muted-foreground">No persisted shift reports are available for this date range.</div>}
        </DashboardChartCard>
      </section>
    </section>

    <ShiftSalesDetails financials={displayedFinancials} reporting={shiftReporting.reporting} productSales={periodReporting.product_sales || shiftReporting.product_sales} categorySales={periodReporting.category_sales || shiftReporting.category_sales} />
    {Number(selectedImportedFinancials.report_count) > 0 && <ShiftSalesDetails
      title="Imported Report Breakdown"
      description={`Persisted imported shift reports in this selection · ${selectedImportedReports.business_date_from} to ${selectedImportedReports.business_date_to}. These reports are already included once in the totals and charts above.`}
      financials={{ ...selectedImportedFinancials, products_sold: selectedImportedReports.products_sold }}
      productSales={selectedImportedReports.product_sales}
      categorySales={selectedImportedReports.category_sales}
      showReportingCompleteness={false}
    />}

    <section className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3" aria-label="Operational indicators">
      <DashboardKpi title="Gross Margin" value={periodFinancials.gross_margin_available ? php.format(Number(periodFinancials.gross_margin)) : 'Cost data unavailable'} detail={periodFinancials.gross_margin_available ? `Product sales less recorded product costs${Number(periodFinancials.provisional_sales) > 0 ? ` · includes ${php.format(Number(periodFinancials.provisional_sales))} provisional sales` : ''}` : 'Cost data unavailable'} icon={Package} unavailable={!periodFinancials.gross_margin_available} />
      <DashboardKpi title="Active Production" value={activeProduction ?? 'Unavailable'} detail="Orders in progress" icon={Factory} unavailable={activeProduction == null} />
      <DashboardKpi title="Low Stock Alerts" value={inventory.warning_count ?? 'Unavailable'} detail={`${inventory.out_of_stock ?? 0} out of stock ? ${inventory.unverified ?? 0} unverified`} icon={AlertTriangle} unavailable={inventory.warning_count == null} />
    </section>

    <section className="grid grid-cols-1 gap-4 xl:grid-cols-2">
      <DashboardPanel title="Branch Alerts" description="Supported operational information for this bakery">
        {!inventory.setup_complete && <div className="mb-3 flex items-start gap-3 rounded-lg border border-amber-300 bg-amber-50 p-3 text-amber-950"><AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" /><div><p className="text-sm font-medium">Inventory setup incomplete</p><p className="mt-0.5 text-xs">{inventory.unverified ?? 0} ingredient balances are not verified. They are not counted as zero stock.</p></div></div>}
        {shiftReporting.reporting?.schedule_configured === false && <div className="mb-3 rounded-lg border border-amber-300 bg-amber-50 p-3 text-xs text-amber-950">Shift-reporting start date has not been configured. Missing reports are not inferred for historical dates.</div>}
        {shiftAlerts.length > 0 && <ul className="mb-3 space-y-2">{shiftAlerts.map((alert, index) => <li key={alert.id || index} className="rounded-lg border p-3"><p className="text-sm font-medium">{alert.title || 'Branch alert'}</p><p className="mt-1 text-xs text-muted-foreground">{alert.detail || ''}</p></li>)}</ul>}
        {stockAlerts.length > 0 && <ul className="space-y-2">{stockAlerts.slice(0, 10).map(item => <li key={item.id} className="flex items-start justify-between gap-3 rounded-lg border p-3"><div className="flex items-start gap-2"><AlertTriangle className={`mt-0.5 h-4 w-4 shrink-0 ${item.stock_status === 'out_of_stock' ? 'text-destructive' : 'text-amber-600'}`} /><div><p className="text-sm font-medium">{item.stock_status === 'out_of_stock' ? 'Out of stock' : 'Low stock'} · {item.name}</p><p className="text-xs text-muted-foreground">{item.current_stock} {item.unit} · reorder point {item.reorder_point} {item.unit}</p></div></div><Badge variant="outline">Verified</Badge></li>)}</ul>}
        {pendingProductionCount > 0 && <div className="mt-3 rounded-lg border p-3"><p className="text-sm font-medium">Production awaiting start</p><p className="mt-0.5 text-xs text-muted-foreground">{pendingProductionCount} draft or scheduled orders are recorded.</p></div>}
        {inventory.setup_complete && stockAlerts.length === 0 && pendingProductionCount === 0 && <div className="rounded-lg border border-dashed p-5 text-sm text-muted-foreground">No supported unresolved alerts are recorded. This does not confirm that every business process is complete.</div>}
      </DashboardPanel>
      <DashboardPanel title="Module Overview" description="Recorded branch activity">
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          <ModuleMetric label="Branch staff" value={totals.staff ?? 0} detail={`${staff.filter(person => person.status === 'active').length} active · ${staff.filter(person => person.status !== 'active').length} inactive or pending`} />
          <ModuleMetric label="Products" value={totals.products ?? '—'} detail="Active catalog" />
          <ModuleMetric label="Ingredients" value={totals.ingredients ?? inventory.items?.length ?? '—'} detail="Branch inventory scope" />
          <ModuleMetric label="Production orders" value={totals.production_orders ?? production.length} detail="Recorded orders" />
          <ModuleMetric label="Pending production" value={totals.pending_production ?? pendingProduction.length} detail="Draft or scheduled" />
          <ModuleMetric label="In progress" value={totals.in_progress_production ?? 'Unavailable'} detail="Active production" />
          <ModuleMetric label="Scheduled" value={totals.scheduled_production ?? 'Unavailable'} detail="Scheduled orders" />
          <ModuleMetric label="Completed" value={totals.completed_production ?? 'Unavailable'} detail="Completed orders" />
          <ModuleMetric label="Draft" value={totals.draft_production ?? 'Unavailable'} detail="Draft orders" />
          <ModuleMetric label="Purchase orders" value={totals.purchase_orders ?? purchases.length} detail="Recorded orders" />
        </div>
      </DashboardPanel>
    </section>

    <section className="grid grid-cols-1 gap-4 xl:grid-cols-2">
      <DashboardPanel title="Branch Team" description="Staff assigned to this bakery">
        {branch.owner && <div className="mb-3 rounded-lg border bg-background p-3"><p className="text-xs text-muted-foreground">Branch Owner</p><p className="mt-1 text-sm font-medium">{branch.owner.full_name}</p></div>}
        {staff.length ? <div className="divide-y">{staff.map(person => <div key={person.id} className="flex items-center justify-between gap-3 py-2.5 text-sm"><span>{person.full_name}<span className="ml-2 text-xs capitalize text-muted-foreground">{person.role.replaceAll('_', ' ')}</span></span><Badge variant="outline">{person.status}</Badge></div>)}</div> : <p className="text-sm text-muted-foreground">No assigned staff records.</p>}
      </DashboardPanel>
      <DashboardPanel title="Inventory Summary" description="Branch balances from verified opening counts">
        {!inventory.setup_complete && <p className="mb-3 rounded-md border border-amber-300 bg-amber-50 p-3 text-xs text-amber-950">Opening-stock verification is incomplete. Legacy global quantities were not assigned to this branch.</p>}
        <div className="mb-3 flex flex-wrap gap-4 text-xs text-muted-foreground"><span>Normal: <b className="text-foreground">{inventory.normal ?? 0}</b></span><span>Low: <b className="text-foreground">{inventory.low_stock ?? 0}</b></span><span>Out: <b className="text-foreground">{inventory.out_of_stock ?? 0}</b></span><span>Unverified: <b className="text-foreground">{inventory.unverified ?? 0}</b></span></div>
        {inventory.items?.length ? <div className="max-h-[360px] overflow-auto rounded-lg border"><table className="w-full min-w-[620px] text-sm"><thead className="sticky top-0 bg-muted/70"><tr className="text-left text-xs text-muted-foreground"><th className="px-3 py-2">Ingredient</th><th className="px-3 py-2">Verified stock</th><th className="px-3 py-2">Reorder level</th><th className="px-3 py-2">Status</th></tr></thead><tbody>{inventory.items.map(item => <tr key={item.id} className="border-t"><td className="px-3 py-2 font-medium">{item.name}</td><td className="px-3 py-2">{item.current_stock == null ? 'Unverified' : `${item.current_stock} ${item.unit}`}</td><td className="px-3 py-2">{item.reorder_point == null ? '—' : `${item.reorder_point} ${item.unit}`}</td><td className="px-3 py-2"><Badge variant="outline" className="capitalize">{item.stock_status?.replaceAll('_', ' ')}</Badge></td></tr>)}</tbody></table></div> : <p className="text-sm text-muted-foreground">No active ingredients are configured for this branch.</p>}
        {branch.id === user?.operational_branch_id && <Button asChild className="mt-3" size="sm" variant="outline"><Link to="/inventory/ingredients">Manage inventory</Link></Button>}
      </DashboardPanel>
      <DashboardPanel title="Production Activity" description="Branch production orders">
        {production.length ? <div className="divide-y">{production.slice(0, 8).map(order => <div key={order.id} className="flex items-center justify-between gap-3 py-2.5 text-sm"><span className="min-w-0 truncate">{order.product?.name || 'Product'} · {Number(order.actual_quantity ?? order.planned_quantity)} {order.unit || ''}</span><Badge variant="outline" className="capitalize">{order.status.replaceAll('_', ' ')}</Badge></div>)}</div> : <p className="text-sm text-muted-foreground">No production orders recorded.</p>}
        <p className="mt-3 text-xs text-muted-foreground">Ingredient usage is actual only when recorded on the production order. Recipe estimates are not treated as consumption.</p>
      </DashboardPanel>
      <DashboardPanel title="Purchasing Activity" description="Branch purchase orders">
        {purchases.length ? <div className="divide-y">{purchases.slice(0, 8).map(order => <div key={order.id} className="flex items-center justify-between gap-3 py-2.5 text-sm"><span>{order.po_number || order.supplier?.name || 'Purchase order'}</span><Badge variant="outline" className="capitalize">{order.status.replaceAll('_', ' ')}</Badge></div>)}</div> : <p className="text-sm text-muted-foreground">No branch purchase orders recorded.</p>}
      </DashboardPanel>
    </section>
    <p className="text-xs text-muted-foreground">Recorded sales less recorded expenses is shown separately from gross margin and net profit. Reporting completeness is tracked independently of recorded sales.</p>
    <section className="rounded-xl border bg-white p-5 shadow-sm">
      <header className="mb-4">
        <h2 className="text-sm font-semibold">Historical Imports — Pending Review: Unresolved Findings and Validation</h2>
        <p className="mt-1 text-xs text-muted-foreground">These findings and validation alerts are counted separately from pending-review source rows in the pending-import summary above. Reviewing an issue does not bypass draft validation or approve a report.</p>
      </header>
      <div className="mb-3 flex flex-wrap gap-2"><Link className="inline-flex h-9 items-center rounded-md border px-3 text-sm" to={investigationWorkflowUrl}>Open Investigation Workflow</Link>{investigationDataAvailable && !readOnlyOversight && unacknowledgedJobIds.length > 0 && <Button size="sm" variant="outline" onClick={acknowledgeAll} disabled={acknowledging}>Acknowledge All Findings</Button>}</div>
      {investigationSummaryQuery.isError ? <div role="alert" className="rounded border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950">Investigation summary is unavailable. Counts are not being treated as zero.<Button className="ml-2" size="sm" variant="outline" onClick={() => investigationSummaryQuery.refetch()}>Retry</Button></div>
        : !investigationDataAvailable ? <p role="status" className="text-sm text-muted-foreground">Loading investigation summary…</p> : <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
        {[["Unresolved findings / validation alerts", investigationSummary.total_unresolved], ["Blocking records", investigationSummary.blocking_records ?? 0], ["Review-ready jobs", investigationSummary.review_ready_jobs ?? 0], ["Confirmed jobs", investigationSummary.confirmed_jobs ?? 0], ["High severity", investigationSummary.high_severity], ["Medium severity", investigationSummary.medium_severity], ["Low severity", investigationSummary.low_severity], ["Acknowledged, unresolved", investigationSummary.acknowledged_unresolved]].map(([label, value]) => <div key={label} className="rounded border p-2"><p className="text-xs text-muted-foreground">{label}</p><p className="text-xl font-semibold tabular-nums">{value}</p></div>)}
      </div>}
      {acknowledgmentError && <p role="alert" className="mt-3 text-sm text-destructive">{acknowledgmentError}</p>}
      {investigationDataAvailable && <div id="unresolved-investigation-issues" className="mt-3 rounded border">
        {investigationsQuery.isError ? <div role="alert" className="p-4 text-sm text-amber-950">Investigation preview is unavailable.<Button className="ml-2" size="sm" variant="outline" onClick={() => investigationsQuery.refetch()}>Retry</Button></div>
          : investigationsQuery.isLoading && !investigationsQuery.data ? <p role="status" className="p-4 text-sm text-muted-foreground">Loading investigation preview…</p>
          : investigationIssues.length ? <div className="max-h-[280px] divide-y overflow-y-auto overscroll-contain sm:max-h-[400px]">{investigationIssues.map(issue => {
          const sourceRowId = issue.source?.source_row_id;
          const reviewUrl = `/shift-reports?importJobId=${encodeURIComponent(issue.job_id)}${issue.finding_id ? `&findingId=${encodeURIComponent(issue.finding_id)}` : !sourceRowId ? '' : `&sourceRowId=${encodeURIComponent(sourceRowId)}`}${readOnlyOversight ? '&readOnly=1' : ''}`;
          const date = issue.business_date ? issueBusinessDateFormatter.format(new Date(`${issue.business_date.slice(0, 10)}T00:00:00Z`)) : 'Date unavailable';
          const dateRange = issue.business_date_range?.from ? `${issue.business_date_range.from} to ${issue.business_date_range.to}` : 'Date range unavailable';
          return <article key={`${issue.job_id}:${issue.finding_id || sourceRowId || 'job'}`} className="flex flex-col gap-2 p-3 sm:flex-row sm:items-start sm:justify-between">
            <div className="min-w-0"><div className="flex flex-wrap items-center gap-2"><h3 className="font-semibold">{issue.product_name || issue.title}</h3><Badge variant="outline" className="capitalize">{issue.severity}</Badge><Badge variant="outline">{issue.acknowledged ? 'Acknowledged' : 'Not acknowledged'}</Badge><Badge variant="outline">{issue.review_status || 'Unresolved'}</Badge><Badge variant="outline">{String(issue.job_status || 'unknown').replaceAll('_',' ')}</Badge></div>
              <p className="mt-1 text-xs text-muted-foreground">{issue.import_source_file_name || 'Imported workbook'} | Dates {dateRange} | {date} | {issue.shift_type || 'Shift unavailable'}{issue.source?.sheet ? ' | ' + issue.source.sheet + ', row ' + issue.source.row : ''}</p>
              <p className="mt-1 text-sm">{issue.description || issue.title}</p>
            </div><Button asChild size="sm" variant="outline" className="shrink-0"><Link to={reviewUrl}>{issue.finding_id ? 'View Investigation' : sourceRowId ? 'Review Source Row' : 'Review Import Rows'}</Link></Button>
          </article>;
        })}</div> : <p className="p-4 text-sm text-muted-foreground">No unresolved investigation findings are recorded for this branch.</p>}
        {investigationsQuery.data?.total > 0 && <div className="flex items-center justify-between gap-3 border-t p-3 text-xs text-muted-foreground"><span>Showing {investigationOffset + 1} to {Math.min(investigationOffset + investigationIssues.length, investigationsQuery.data.total)} of {investigationsQuery.data.total} investigation items</span><div className="flex gap-2"><Button size="sm" variant="outline" onClick={() => setInvestigationOffset(offset => Math.max(0, offset - 20))} disabled={investigationOffset === 0 || investigationsQuery.isFetching}>Previous</Button><Button size="sm" variant="outline" onClick={() => setInvestigationOffset(offset => offset + 20)} disabled={!investigationsQuery.data.has_more || investigationsQuery.isFetching}>Next</Button></div></div>}
      </div>}
    </section>
    {canViewPendingImports && <PendingImportSummary query={pendingImportsQuery} offset={pendingImportOffset} onOffsetChange={setPendingImportOffset} readOnlyOversight={readOnlyOversight} />}
  </main>;
}
