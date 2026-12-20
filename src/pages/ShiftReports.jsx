import { useMemo, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { api } from '@/api/client';
import { useAuth } from '@/lib/AuthContext';
import SpreadsheetImportPanel from '@/components/shift-reports/SpreadsheetImportPanel';
import { filterReportsForImport } from '@/lib/imported-records';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { DashboardKpi, DashboardPageHeader, DashboardPanel, ModuleMetric } from '@/components/dashboard/DashboardPrimitives';
import { AlertTriangle, ClipboardList, FileSpreadsheet, Plus, RefreshCw, Search } from 'lucide-react';

const todayInManila = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Manila', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
const php = new Intl.NumberFormat('en-PH', { style: 'currency', currency: 'PHP' });
export const getShiftReportStatusLabel = value => ({ draft: 'Pending', submitted: 'Submitted', under_review: 'Submitted', approved: 'Confirmed', correction_requested: 'Correction Required' }[value] || String(value || '').replaceAll('_', ' '));
export const shiftReportStatusMatchesFilter = (status, filter) => filter === 'all' || ({ pending: ['draft'], submitted: ['submitted','under_review'], confirmed: ['approved'], correction_required: ['correction_requested'], rejected: ['rejected'] }[filter] || []).includes(status);
const statusStyle = status => ({ approved: 'border-emerald-200 bg-emerald-50 text-emerald-800', correction_requested: 'border-amber-200 bg-amber-50 text-amber-800', rejected: 'border-red-200 bg-red-50 text-red-800', submitted: 'border-blue-200 bg-blue-50 text-blue-800', under_review: 'border-blue-200 bg-blue-50 text-blue-800' }[status] || '');

function amount(value) { return value == null ? '—' : php.format(Number(value)); }

function ImportedShiftReportTable({ reports, actorId, returnTo, canManageImportedDrafts = false }) {
  return <div className="overflow-auto rounded-lg border"><table className="w-full min-w-[760px] text-sm">
    <thead className="bg-muted/60 text-left text-xs text-muted-foreground"><tr><th className="px-3 py-2.5">Business date</th><th className="px-3 py-2.5">Shift</th><th className="px-3 py-2.5">Status</th><th className="px-3 py-2.5">Product lines</th><th className="px-3 py-2.5">Source workbook</th><th className="px-3 py-2.5" /></tr></thead>
    <tbody>{reports.map(report => {
      const canContinue = ['draft','correction_requested'].includes(report.status) && (report.reporter_id === actorId || canManageImportedDrafts);
      return <tr key={report.id} className="border-t">
        <td className="px-3 py-2.5">{report.business_date?.slice(0, 10)}</td>
        <td className="px-3 py-2.5 capitalize">{report.shift_type}</td>
        <td className="px-3 py-2.5"><Badge variant="outline" className={`capitalize ${statusStyle(report.status)}`}>{report.status === 'draft' ? 'Draft — Needs Review' : getShiftReportStatusLabel(report.status)}</Badge></td>
        <td className="px-3 py-2.5 tabular-nums">{report.product_line_count ?? 0}</td>
        <td className="px-3 py-2.5">{report.source_file_name || 'Imported workbook'}</td>
        <td className="px-3 py-2.5 text-right"><Button asChild size="sm" variant="outline"><Link to={canContinue ? `/shift-reports/${report.id}/edit` : `/shift-reports/${report.id}`} state={{ from: returnTo }}>{canContinue ? 'Continue' : 'View report'}</Link></Button></td>
      </tr>;
    })}</tbody>
  </table></div>;
}

export default function ShiftReports() {
  const { user } = useAuth();
  const location = useLocation();
  const importJobId = new URLSearchParams(location.search || '').get('importJobId')?.trim() || '';
  const findingId = new URLSearchParams(location.search || '').get('findingId')?.trim() || '';
  const sourceRowId = new URLSearchParams(location.search || '').get('sourceRowId')?.trim() || '';
  const readOnlyReview = new URLSearchParams(location.search || '').get('readOnly') === '1';
  const isImportMode = new URLSearchParams(location.search || '').get('importMode') === '1';
  const isFreshImport = new URLSearchParams(location.search || '').get('newImport') === '1';
  const returnReportId = new URLSearchParams(location.search || '').get('returnReportId')?.trim() || '';
  const isImportedView = Boolean(importJobId);
  const isImportWorkflowOnly = isImportMode && !isImportedView;
  const isImportView = isImportMode || isImportedView;
  const isAdmin = user?.role === 'admin';
  const isOwner = user?.role === 'owner';
  const isOperationalStaff = ['manager','cashier','production_staff'].includes(user?.role);
  const canCreate = isOperationalStaff || isAdmin || isOwner;
  const actorId = user?.id || user?.sub;
  const isReview = location.pathname.endsWith('/review');
  const [businessDate, setBusinessDate] = useState(todayInManila());
  const [shiftFilter, setShiftFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [varianceFilter, setVarianceFilter] = useState('all');
  const [search, setSearch] = useState('');
  const filters = { businessDate };
  const summaryQuery = useQuery({ queryKey: ['shift-report-summary', user?.id, businessDate], queryFn: () => api.shiftReports.summary(filters), enabled: (isAdmin || isOwner) && !isImportedView && !isImportMode, refetchInterval: 30000, refetchOnWindowFocus: true });
  const listQuery = useQuery({ queryKey: ['shift-reports', user?.id, isReview ? 'review' : 'mine', businessDate], queryFn: () => isReview ? api.shiftReports.reviewQueue({ businessDate }) : api.shiftReports.list({ businessDate }), enabled: (isOperationalStaff || isReview) && !isImportedView && !isImportMode, refetchInterval: 30000, refetchOnWindowFocus: true });
  const importedRecordsQuery = useQuery({ queryKey: ['spreadsheet-import-records', user?.id, importJobId], queryFn: () => api.spreadsheetImport.records(importJobId), enabled: isImportedView && !readOnlyReview, retry: false });
  const reports = isImportedView
    ? filterReportsForImport(importedRecordsQuery.data?.reports || [], importedRecordsQuery.data, importJobId)
    : isReview ? listQuery.data || [] : isAdmin || isOwner ? summaryQuery.data?.reports || [] : listQuery.data || [];
  const filteredReports = useMemo(() => reports.filter(report => {
    if (shiftFilter !== 'all' && report.shift_type !== shiftFilter) return false;
    if (!shiftReportStatusMatchesFilter(report.status, statusFilter)) return false;
    if (varianceFilter !== 'all' && report.variance_kind !== varianceFilter) return false;
    return `${report.branch?.name || ''} ${report.reporter?.full_name || ''} ${report.reporter?.username || ''} ${report.notes || ''} ${report.source_file_name || ''}`.toLowerCase().includes(search.toLowerCase());
  }), [reports, shiftFilter, statusFilter, varianceFilter, search]);
  const isLoading = isImportWorkflowOnly ? false : isImportedView ? importedRecordsQuery.isLoading : summaryQuery.isLoading || listQuery.isLoading;
  const isError = isImportedView ? importedRecordsQuery.isError : summaryQuery.isError || listQuery.isError;
  const error = isImportedView ? importedRecordsQuery.error : summaryQuery.error || listQuery.error;
  const title = isImportWorkflowOnly ? (isFreshImport ? 'Import New Spreadsheet' : 'Import Spreadsheet') : isImportedView ? 'Imported Shift Reports' : isReview ? 'Shift Report Review Queue' : isAdmin ? 'Shift Reporting Monitor' : isOwner ? 'Branch Shift Reports' : 'My Shift Reports';
  const summary = summaryQuery.data;
  const overviewReports = summary?.reporting;

  return <main className="space-y-5 p-5 md:p-6">
    <DashboardPageHeader title={title} subtitle={isImportWorkflowOnly ? 'Upload a workbook, review products and source rows, inspect investigation findings, and confirm only after validation.' : isAdmin ? `Monitor shift reports for ${user?.operational_branch_name || 'your assigned bakery'}; other bakeries are available through Branches oversight.` : isOwner ? 'Review shift reports for your assigned bakery.' : 'Prepare and track your morning and night shift reports for your assigned bakery.'} action={<>
      {isImportView && <Button asChild size="sm" variant="outline"><Link to="/shift-reports"><ClipboardList className="mr-2 h-4 w-4" />Back to Shift Reporting Monitor</Link></Button>}
      {isImportedView && returnReportId && <Button asChild size="sm" variant="outline"><Link to={`/shift-reports/${encodeURIComponent(returnReportId)}`}>Back to Shift Report</Link></Button>}
      {!isImportView && canCreate && <Button asChild size="default" className="min-h-11 px-5 text-sm font-semibold"><Link to="/shift-reports/new"><Plus className="mr-2 h-4 w-4" />New Shift Report</Link></Button>}
      {!isImportView && (isAdmin || isOwner) && !isReview && <Button asChild size="default" variant="outline" className="min-h-11 px-5 text-sm font-semibold"><Link to="/shift-reports?importMode=1&newImport=1"><FileSpreadsheet className="mr-2 h-4 w-4" />Import New Spreadsheet</Link></Button>}
      {!isImportView && <Button size="icon" variant="outline" aria-label="Refresh shift reports" onClick={() => { summaryQuery.refetch(); listQuery.refetch(); }} disabled={summaryQuery.isFetching || listQuery.isFetching}><RefreshCw className={`h-4 w-4 ${summaryQuery.isFetching || listQuery.isFetching ? 'animate-spin' : ''}`} /></Button>}
    </>} />

    {!isImportView && (isAdmin || isOwner) && <nav aria-label="Shift report views" className="flex flex-wrap gap-2">
      <Button asChild size="sm" variant={!isReview ? 'default' : 'outline'}><Link to="/shift-reports">All reports</Link></Button>
      <Button asChild size="sm" variant={isReview ? 'default' : 'outline'}><Link to="/shift-reports/review">Review queue</Link></Button>
    </nav>}

    {isImportView && !isReview && (isAdmin || isOwner || isImportedView && user?.role === 'manager') && <SpreadsheetImportPanel key={importJobId || (isFreshImport ? 'fresh-upload' : 'new-import')} user={user} restoreJobId={importJobId} initialFindingId={findingId} initialSourceRowId={sourceRowId} readOnlyReview={readOnlyReview} freshUpload={isFreshImport} />}

    {!isImportWorkflowOnly && <DashboardPanel title={isImportedView ? 'Imported shift reports' : isReview ? 'Reports requiring action' : isAdmin ? 'Shift reports' : isOwner ? 'Branch report history' : 'My reports'} description={isImportedView ? 'Saved reports from the confirmed workbook. Drafts remain in the normal review workflow.' : isReview ? 'Review submitted reports or respond to correction requests.' : 'Search reports and open details or continue a draft.'}>
      {isImportedView && <div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded border border-emerald-300 bg-emerald-50 p-3 text-sm"><span>{importedRecordsQuery.data?.source_file_name || 'Loading confirmed import'} · {filteredReports.length} imported reports</span><Button asChild size="sm" variant="outline"><Link to="/shift-reports">Clear imported-record filter</Link></Button></div>}
      <div className="mb-4 flex flex-wrap gap-2">
        {!isImportedView && <label className="text-xs font-medium">Business date<input aria-label="Business date filter" type="date" value={businessDate} onChange={event => setBusinessDate(event.target.value)} className="mt-1 h-9 rounded-md border bg-background px-2 text-sm" /></label>}
        <label className="text-xs font-medium">Shift<select value={shiftFilter} onChange={event => setShiftFilter(event.target.value)} className="mt-1 h-9 rounded-md border bg-background px-2 text-sm"><option value="all">All shifts</option><option value="morning">Morning</option><option value="night">Night</option></select></label>
        <label className="text-xs font-medium">Status<select value={statusFilter} onChange={event => setStatusFilter(event.target.value)} className="mt-1 h-9 rounded-md border bg-background px-2 text-sm"><option value="all">All statuses</option><option value="pending">Pending</option><option value="submitted">Submitted</option><option value="confirmed">Confirmed</option><option value="correction_required">Correction Required</option><option value="rejected">Rejected</option></select></label>
        <label className="text-xs font-medium">Cash variance<select value={varianceFilter} onChange={event => setVarianceFilter(event.target.value)} className="mt-1 h-9 rounded-md border bg-background px-2 text-sm"><option value="all">Any variance</option><option value="balanced">Balanced</option><option value="shortage">Shortage</option><option value="overage">Overage</option></select></label>
        <label className="min-w-48 flex-1 text-xs font-medium">Search<div className="relative mt-1"><Search className="absolute left-2 top-2.5 h-4 w-4 text-muted-foreground" /><input value={search} onChange={event => setSearch(event.target.value)} className="h-9 w-full rounded-md border bg-background pl-8 pr-3 text-sm" placeholder="Cashier, branch, notes" /></div></label>
      </div>
      {isLoading ? <p className="py-8 text-center text-sm text-muted-foreground">Loading shift reports…</p> : isError ? <div className="rounded-lg border p-4 text-sm text-destructive">Could not load shift reports. {error?.message}<Button className="ml-3" size="sm" variant="outline" onClick={() => isImportedView ? importedRecordsQuery.refetch() : (summaryQuery.refetch(), listQuery.refetch())}>Retry</Button></div> : isImportedView ? filteredReports.length ? <ImportedShiftReportTable reports={filteredReports} actorId={actorId} canManageImportedDrafts={isAdmin || isOwner} returnTo={`${location.pathname}${location.search}`} /> : <div className="rounded-lg border border-dashed p-8 text-center"><ClipboardList className="mx-auto h-7 w-7 text-muted-foreground" /><p className="mt-2 text-sm font-medium">No imported shift reports found.</p></div> : filteredReports.length ? <div className="overflow-auto rounded-lg border"><table className="w-full min-w-[860px] text-sm"><thead className="bg-muted/60 text-left text-xs text-muted-foreground"><tr><th className="px-3 py-2.5">Business date</th><th className="px-3 py-2.5">Branch</th><th className="px-3 py-2.5">Shift</th><th className="px-3 py-2.5">Cashier</th><th className="px-3 py-2.5">Sales / products</th><th className="px-3 py-2.5">Expenses</th><th className="px-3 py-2.5">Variance</th><th className="px-3 py-2.5">Status</th><th className="px-3 py-2.5" /></tr></thead><tbody>{filteredReports.map(report => <tr key={report.id} className="border-t"><td className="px-3 py-2.5">{report.business_date?.slice(0, 10)}</td><td className="px-3 py-2.5">{report.branch?.name || 'Assigned branch'}</td><td className="px-3 py-2.5 capitalize">{report.shift_type}</td><td className="px-3 py-2.5">{report.reporter?.full_name || report.reporter?.username}</td><td className="px-3 py-2.5 tabular-nums">{amount(report.reported_sales_total)}<div className="text-xs text-muted-foreground">Products {amount(report.gross_product_sales)} · {report.total_quantity_sold ?? 0} units</div></td><td className="px-3 py-2.5 tabular-nums">{amount(report.total_expenses)}</td><td className={`px-3 py-2.5 tabular-nums ${report.variance_kind === 'shortage' ? 'text-destructive' : report.variance_kind === 'overage' ? 'text-amber-700' : ''}`}>{report.cash_variance == null ? 'Not counted' : amount(report.cash_variance)}</td><td className="px-3 py-2.5"><Badge variant="outline" className={`capitalize ${statusStyle(report.status)}`}>{report.status === 'draft' ? 'Draft — Needs Review' : getShiftReportStatusLabel(report.status)}</Badge></td><td className="px-3 py-2.5 text-right"><Button asChild size="sm" variant="outline"><Link to={(['draft','correction_requested'].includes(report.status) && (isOperationalStaff || (['admin','owner'].includes(user?.role) && (report.reporter_id === actorId || report.import_job_id)))) ? `/shift-reports/${report.id}/edit` : `/shift-reports/${report.id}`} state={{ from: `${location.pathname}${location.search}` }}>{['draft','correction_requested'].includes(report.status) && (isOperationalStaff || (['admin','owner'].includes(user?.role) && (report.reporter_id === actorId || report.import_job_id))) ? 'Continue' : 'View'}</Link></Button></td></tr>)}</tbody></table></div> : <div className="rounded-lg border border-dashed p-8 text-center"><ClipboardList className="mx-auto h-7 w-7 text-muted-foreground" /><p className="mt-2 text-sm font-medium">No shift reports match these filters.</p><p className="mt-1 text-xs text-muted-foreground">A missing report is different from an approved report with zero sales.</p></div>}
    </DashboardPanel>}

    {!isImportedView && !isImportMode && (isAdmin || isOwner) && <section id="overview" className="space-y-4" aria-labelledby="shift-report-overview-title">
      <h2 id="shift-report-overview-title" className="font-sora text-lg font-semibold">Overview</h2>
      <section className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <DashboardKpi title="Reports Submitted" value={overviewReports?.reports_submitted ?? '—'} detail="For selected business date" icon={ClipboardList} />
        <DashboardKpi title="Reports Confirmed" value={overviewReports?.reports_approved ?? '—'} detail="Confirmed reports remain forecasting eligible" icon={ClipboardList} />
        <DashboardKpi title="Awaiting Review" value={overviewReports?.reports_awaiting_review ?? '—'} detail="Submitted or under review" icon={AlertTriangle} />
        <DashboardKpi title="Missing Shifts" value={(overviewReports?.missing_morning_reports ?? 0) + (overviewReports?.missing_night_reports ?? 0)} detail={`${overviewReports?.missing_morning_reports ?? 0} morning · ${overviewReports?.missing_night_reports ?? 0} night`} icon={AlertTriangle} />
      </section>
      <DashboardPanel title="Recorded product sales" description="Product breakdown totals across the selected date; payment and cash reconciliation remains separate below.">
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-5">
          <ModuleMetric label="Morning sales" value={amount(summary?.product_sales_summary?.morning_sales)} />
          <ModuleMetric label="Night sales" value={amount(summary?.product_sales_summary?.night_sales)} />
          <ModuleMetric label="Total daily sales" value={amount(summary?.product_sales_summary?.total_sales)} />
          <ModuleMetric label="Products sold" value={summary?.product_sales_summary?.products_sold ?? '—'} detail="Net quantity from recorded product rows" />
          <ModuleMetric label="Inventory discrepancies" value={summary?.product_sales_summary?.inventory_discrepancies ?? '—'} detail="Negative calculated quantities" />
        </div>
      </DashboardPanel>
      <DashboardPanel title="Approved financial summary" description="Finalized totals include approved shift reports only. Missing reports are not treated as zero sales.">
        {summary?.financials?.reporting_complete ? <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <ModuleMetric label="Approved reported sales" value={amount(summary.financials.approved_sales)} detail="Complete selected business date" />
          <ModuleMetric label="Approved expenses" value={amount(summary.financials.approved_expenses)} />
          <ModuleMetric label="Confirmed shortages" value={amount(summary.financials.confirmed_shortages)} />
          <ModuleMetric label="Confirmed overages" value={amount(summary.financials.confirmed_overages)} />
        </div> : <div className="rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-950"><p className="font-medium">Reporting incomplete</p><p className="mt-1 text-xs">{summary?.financials?.reason || 'Loading expected shift status.'}</p><p className="mt-2 text-xs">Approved reports so far: {amount(summary?.financials?.provisional_approved_sales)}</p></div>}
      </DashboardPanel>
      {summary?.unconfigured_branches?.length > 0 && <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-950"><p className="font-medium">Reporting schedule needs setup</p><p className="mt-1 text-xs">Missing shifts are not inferred for {summary.unconfigured_branches.map(branch => branch.branch_name).join(', ')} until a Super Admin sets the reporting start date.</p></div>}
      <DashboardPanel title="Expected shift status" description={`Asia/Manila business date · ${businessDate}`}>
        {summary?.shifts?.length ? <div className="grid gap-2 sm:grid-cols-2">{summary.shifts.map(shift => <div key={`${shift.branch_id}:${shift.shift_type}`} className="flex items-center justify-between gap-3 rounded-lg border px-3 py-2.5"><span className="text-sm"><b>{shift.branch_name}</b><span className="ml-2 capitalize text-muted-foreground">{shift.shift_type}</span></span><Badge variant="outline" className={`capitalize ${statusStyle(shift.status)}`}>{getShiftReportStatusLabel(shift.status)}</Badge></div>)}</div> : <p className="text-sm text-muted-foreground">No active branch schedule is available.</p>}
      </DashboardPanel>
      {isAdmin && <DashboardPanel title="Reporting notes" description="Controls and measurement rules">
      <ul className="space-y-2 text-xs text-muted-foreground"><li>Reported net sales = payment method totals − separately recorded refunds − separately recorded discounts + additions − deductions.</li><li>Only approved reports contribute to finalized sales and expense totals. Incomplete days remain visibly incomplete.</li><li>Any nonzero cash variance is flagged for review; no arbitrary currency threshold is applied.</li><li>Sales images are stored with the report and included in its audit history. AI extraction remains disabled; staff enter product counts manually.</li></ul>
      </DashboardPanel>}
    </section>}
  </main>;
}
