import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ApiError, api } from '@/api/client';
import { useAuth } from '@/lib/AuthContext';
import { useToast } from '@/components/ui/use-toast';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { DashboardPageHeader, DashboardPanel, ModuleMetric } from '@/components/dashboard/DashboardPrimitives';
import { formatManilaHistoryTimestamp, getAuditEventTimestamp, parseHistoryTimestamp } from '@/lib/shift-report-history';
import ImportedSourceRowDetails from '@/components/shift-reports/ImportedSourceRowDetails';
import { AlertTriangle, ArrowLeft, CheckCircle2, Clock3, FileText, RefreshCw, RotateCcw, XCircle } from 'lucide-react';

const php = new Intl.NumberFormat('en-PH', { style: 'currency', currency: 'PHP' });
const money = value => value == null ? 'Not counted' : php.format(Number(value));
const label = value => String(value || '').replaceAll('_',' ');
const reportStatusLabel = value => ({ draft: 'Pending', submitted: 'Submitted', under_review: 'Submitted', approved: 'Confirmed', correction_requested: 'Correction Required' }[value] || label(value));
const historyActionLabel = value => ({ self_confirmed: 'self-confirmed', approved: 'independently confirmed' }[value] || label(value));

export default function ShiftReportDetail() {
  const { id } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const { user } = useAuth();
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [reason, setReason] = useState('');
  const [showConfirmation, setShowConfirmation] = useState(false);
  const [confirmationAcknowledged, setConfirmationAcknowledged] = useState(false);
  const [confirmationExplanation, setConfirmationExplanation] = useState('');
  const [sourceOffset, setSourceOffset] = useState(0);
  const reportQuery = useQuery({ queryKey: ['shift-report', id], queryFn: () => api.shiftReports.get(id), retry: false });
  const salesImageQuery = useQuery({ queryKey: ['shift-report-image', id], queryFn: () => api.shiftReports.getImage(id), enabled: Boolean(reportQuery.data?.sales_image), retry: false });
  const [salesImageUrl, setSalesImageUrl] = useState('');
  useEffect(() => {
    if (!salesImageQuery.data) return undefined;
    const url = URL.createObjectURL(salesImageQuery.data);
    setSalesImageUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [salesImageQuery.data]);
  const historyQuery = useQuery({ queryKey: ['shift-report-history', id], queryFn: () => api.shiftReports.history(id), enabled: Boolean(reportQuery.data), retry: false });
  const importSourceQuery = useQuery({ queryKey:['shift-report-import-source',id,sourceOffset], queryFn:()=>api.shiftReports.importSource(id,{offset:sourceOffset,limit:100}), enabled:Boolean(reportQuery.data?.import_job_id), retry:false });
  useEffect(()=>setSourceOffset(0),[id]);
  useEffect(() => {
    if (!import.meta.env.DEV || !historyQuery.data?.events) return;
    const invalidCount = historyQuery.data.events.filter(event => !parseHistoryTimestamp(getAuditEventTimestamp(event).value)).length;
    if (invalidCount) console.warn('[ShiftReportDetail] Missing or invalid audit-event timestamps.', { count: invalidCount });
  }, [historyQuery.data]);
  const update = useMutation({
    mutationFn: /** @param {'review'|'approve'|'correction'|'reject'} action */ async action => {
      if (action === 'review') return api.shiftReports.startReview(id);
      if (action === 'approve') return api.shiftReports.approve(id);
      if (action === 'correction') return api.shiftReports.requestCorrection(id, reason);
      if (action === 'reject') return api.shiftReports.reject(id, reason);
      throw new Error('Unknown report action');
    },
    onSuccess: async report => {
      setReason('');
      queryClient.setQueryData(['shift-report', id], report);
      await queryClient.invalidateQueries({ queryKey: ['shift-report-history', id] });
      await queryClient.invalidateQueries({ queryKey: ['shift-report-summary'] });
      await queryClient.invalidateQueries({ queryKey: ['shift-reports'] });
      await queryClient.invalidateQueries({ queryKey: ['global-dashboard'] });
      await queryClient.invalidateQueries({ queryKey: ['branch-dashboard'] });
      await queryClient.invalidateQueries({ queryKey: ['global-branch-dashboard'] });
      toast({ title: `Shift report ${report.status.replaceAll('_',' ')}` });
    },
    onError: error => toast({ title: 'Could not update shift report', description: error.message, variant: 'destructive' }),
  });
  const confirmation = useMutation({
    mutationFn: async () => {
      const report = await api.shiftReports.confirm(id, { acknowledged: confirmationAcknowledged, explanation: confirmationExplanation });
      if (!report || report.id !== id || report.status !== 'approved') {
        throw new Error('The server did not return a confirmed report. Refresh the report before trying again.');
      }
      return report;
    },
    onSuccess: report => {
      setShowConfirmation(false);
      setConfirmationAcknowledged(false);
      setConfirmationExplanation('');
      queryClient.setQueryData(['shift-report', id], report);
      toast({ title: 'Shift report confirmed', description: report.self_confirmed ? 'Self-confirmation is recorded in the audit history.' : undefined });
      // The confirmation response is authoritative for this detail view. Refresh
      // related views in the background so a failed GET cannot turn a successful
      // POST into a misleading confirmation error.
      void Promise.allSettled([
        queryClient.invalidateQueries({ queryKey: ['shift-report-history', id] }),
        queryClient.invalidateQueries({ queryKey: ['shift-report-summary'] }),
        queryClient.invalidateQueries({ queryKey: ['shift-reports'] }),
        queryClient.invalidateQueries({ queryKey: ['global-dashboard'] }),
        queryClient.invalidateQueries({ queryKey: ['branch-dashboard'] }),
        queryClient.invalidateQueries({ queryKey: ['global-branch-dashboard'] }),
      ]);
    },
    onError: error => toast({
      title: 'Could not confirm shift report',
      description: error instanceof ApiError && error.status === 404 && error.code === 'NOT_FOUND'
        ? 'The connected backend returned a route-level 404. Verify VITE_API_BASE_URL and restart the Crustos backend, then refresh this page.'
        : error.message,
      variant: 'destructive',
    }),
  });
  const report = reportQuery.data;
  const userId = user?.id || user?.sub;
  const isSameBakery = Boolean(user?.operational_branch_id && report?.branch_id === user.operational_branch_id);
  const isReviewer = ['admin','owner'].includes(user?.role) && isSameBakery && report?.reporter_id !== userId;
  const variance = report?.cash_variance == null ? null : Number(report.cash_variance);
  const safeReportsPath = user?.role === 'cashier' || user?.role === 'production_staff' ? '/shift-reports/mine' : user?.role === 'owner' ? '/shift-reports/review' : '/shift-reports';
  const requestedReturn = location.state?.from;
  const allowedReturnPaths = user?.role === 'admin' || user?.role === 'owner' ? ['/shift-reports','/shift-reports/review'] : user?.role === 'cashier' || user?.role === 'production_staff' ? ['/shift-reports','/shift-reports/mine'] : ['/shift-reports'];
  const returnPath = typeof requestedReturn === 'string' && allowedReturnPaths.includes(requestedReturn.split('?')[0]) ? requestedReturn : safeReportsPath;
  const [returnPathname, returnSearch = ''] = returnPath.split('?');
  const returnParams = new URLSearchParams(returnSearch);
  const importFilter = new URLSearchParams(location.search).get('importJobId');
  if (importFilter && !returnParams.has('importJobId')) returnParams.set('importJobId', importFilter);
  const backToReports = `${returnPathname}${returnParams.size ? `?${returnParams}` : ''}`;
  const reviewImportParams = new URLSearchParams({ importJobId: report?.import_job_id || '', returnReportId: id });

  if (reportQuery.isLoading) return <main className="p-6 text-sm text-muted-foreground">Loading shift report…</main>;
  if (reportQuery.isError || !report) return <main className="p-6"><Card><CardContent className="p-5 text-sm text-destructive">Could not load this report. {reportQuery.error?.message}<Button asChild className="ml-3" size="sm" variant="outline"><Link to="/shift-reports">Return to Shift Reports</Link></Button></CardContent></Card></main>;
  const canEditImportedDraft = Boolean(report.import_job_id && ['admin','owner'].includes(user?.role));
  const canEdit = ['admin','owner','manager','cashier','production_staff'].includes(user?.role) && (report.reporter_id === userId || canEditImportedDraft) && isSameBakery && ['draft','correction_requested'].includes(report.status);
  const canConfirm = ['admin','owner'].includes(user?.role) && isSameBakery && report.status === 'submitted';
  const selfConfirmation = report.reporter_id === userId;
  const canStartReview = isReviewer && report.status === 'submitted';
  const canApprove = isReviewer && report.status === 'under_review';
  const canRequestCorrection = isReviewer && ['submitted','under_review','approved'].includes(report.status);
  const canReject = isReviewer && ['submitted','under_review'].includes(report.status);
  const confirmationWarnings = Array.isArray(report.confirmation_warnings) ? report.confirmation_warnings : [];
  const hasMaterialWarnings = confirmationWarnings.some(warning => warning.severity === 'material');

  return <main className="mx-auto max-w-5xl space-y-5 p-5 md:p-6">
    <DashboardPageHeader title={`${report.branch?.name || 'Branch'} · ${label(report.shift_type)} shift`} subtitle={`${report.business_date?.slice(0,10)} · Reported by ${report.reporter?.full_name || report.reporter?.username}`} action={<>
      <Button asChild size="sm" variant="outline"><Link to={backToReports}><ArrowLeft className="mr-2 h-4 w-4" />Back to reports</Link></Button>
      {report.import_job_id && <Button asChild size="sm" variant="outline"><Link to={`/shift-reports?${reviewImportParams}`} state={{ from: backToReports }}>Review Import</Link></Button>}
      <Badge variant="outline" className="capitalize">{report.import_job_id && report.status === 'draft' ? 'Draft — Needs Review' : reportStatusLabel(report.status)}</Badge>
      {canConfirm && <Button size="sm" onClick={() => setShowConfirmation(true)}><CheckCircle2 className="mr-2 h-4 w-4" />Confirm Report</Button>}
      <Button size="icon" variant="outline" aria-label="Refresh report" onClick={() => { reportQuery.refetch(); historyQuery.refetch(); }} disabled={reportQuery.isFetching}><RefreshCw className={`h-4 w-4 ${reportQuery.isFetching ? 'animate-spin' : ''}`} /></Button>
    </>} />
    {report.import_job_id&&<DashboardPanel title="Spreadsheet import source" description="Source values and corrections remain linked to this historical report. This link does not create POS transactions or change current stock.">{report.status === 'draft' && <div role="status" className="mb-3 rounded border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950"><b>Draft — Needs Review.</b> This report is excluded from approved finance, inventory, and forecasting until the source issues are corrected and normal validation succeeds.</div>}
      {importSourceQuery.isLoading?<p className="text-sm text-muted-foreground">Loading source records…</p>:importSourceQuery.isError?<p className="text-sm text-destructive">Could not load import source: {importSourceQuery.error.message}</p>:<>
        <div className="grid gap-2 text-sm sm:grid-cols-2"><p><b>Workbook:</b> {importSourceQuery.data.job.sourceFileName || importSourceQuery.data.job.source_file_name}</p><p><b>Import mapping:</b> {(importSourceQuery.data.job.aiMetadata || importSourceQuery.data.job.ai_metadata)?.status?.replaceAll('_',' ') || 'unknown'}{(importSourceQuery.data.job.aiMetadata || importSourceQuery.data.job.ai_metadata)?.model ? ` · ${(importSourceQuery.data.job.aiMetadata || importSourceQuery.data.job.ai_metadata).model}` : ''}</p><p><b>Source rows:</b> {importSourceQuery.data.total}</p>{importSourceQuery.data.job.review_summary && <p className="sm:col-span-2"><b>Review queue:</b> {importSourceQuery.data.job.review_summary.pending_review_row_count ?? 0} pending-review rows · {importSourceQuery.data.job.review_summary.unresolved_finding_count ?? 0} unresolved findings · {importSourceQuery.data.job.review_summary.missing_quantity_count ?? 0} missing quantities · {importSourceQuery.data.job.review_summary.missing_financial_value_count ?? 0} missing financial values · {importSourceQuery.data.job.review_summary.duplicate_product_count ?? 0} duplicate product rows · {importSourceQuery.data.job.review_summary.inventory_mismatch_count ?? 0} inventory mismatches · {importSourceQuery.data.job.review_summary.delivery_return_discrepancy_count ?? 0} delivery / return discrepancies · {importSourceQuery.data.job.review_summary.unverified_product_mapping_count ?? 0} unverified product mappings.</p>}<details className="text-xs"><summary className="cursor-pointer text-muted-foreground">View import audit metadata</summary><dl className="mt-2 grid gap-1"><div><dt className="inline font-medium">Import job:</dt> <dd className="inline break-all">{importSourceQuery.data.job.id}</dd></div><div><dt className="inline font-medium">SHA-256:</dt> <dd className="inline break-all">{importSourceQuery.data.job.sourceHash || importSourceQuery.data.job.source_hash || 'Not available'}</dd></div></dl></details></div>
<div className="mt-3 max-h-[26rem] space-y-2 overflow-auto">{importSourceQuery.data.rows.map((row,index)=><ImportedSourceRowDetails key={`${row.sourceSheet || row.source_sheet}-${row.sourceRow || row.source_row}-${row.sourceRowId || index}`} row={row} />)}</div><div className="mt-2 flex items-center justify-between text-xs"><span>{sourceOffset+1}–{Math.min(sourceOffset+importSourceQuery.data.rows.length,importSourceQuery.data.total)} of {importSourceQuery.data.total} source rows</span><div className="flex gap-2"><Button size="sm" variant="outline" disabled={sourceOffset===0} onClick={()=>setSourceOffset(Math.max(0,sourceOffset-100))}>Previous</Button><Button size="sm" variant="outline" disabled={sourceOffset+100>=importSourceQuery.data.total} onClick={()=>setSourceOffset(sourceOffset+100)}>Next</Button></div></div>
      </>}
    </DashboardPanel>}
    {report.status === 'correction_requested' && <div className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950"><b>Correction requested.</b> Review the event history below. {canEdit && <Button size="sm" className="ml-2" onClick={() => navigate(`/shift-reports/${id}/edit`)}>Edit and resubmit</Button>}</div>}
    {report.status === 'rejected' && <div className="rounded-lg border border-destructive/40 bg-destructive/5 p-3 text-sm"><b>Report rejected.</b> The decision reason is preserved in the event history.</div>}
    {report.status === 'approved' && report.revision > 0 && <div className="rounded-lg border border-emerald-300 bg-emerald-50 p-3 text-sm text-emerald-950">Confirmed revision {report.revision}. Any later change requires an explicit amendment request and a new review.{report.self_confirmed ? ' This report was self-confirmed.' : ' This report was independently confirmed.'}</div>}

    {confirmationWarnings.length > 0 && <DashboardPanel title="Reconciliation issues to review" description="Review these items before confirming the report.">
      <ul className="space-y-2">{confirmationWarnings.map(warning => <li key={warning.code} className="flex gap-2 rounded-md border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950"><AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" /><span>{warning.message}{warning.amount != null ? ` (${money(warning.amount)})` : ''}{warning.products?.length ? ` · ${warning.products.join(', ')}` : ''}</span></li>)}</ul>
    </DashboardPanel>}
    {canConfirm && showConfirmation && <DashboardPanel title="Confirm Report" description={selfConfirmation ? 'This report will be recorded as self-confirmed.' : 'This report will be recorded as an independent confirmation.'}>
      {confirmationWarnings.length ? <div className="mb-3 rounded-md border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950">Read each listed cash, sales, or product-quantity issue before continuing.</div> : <p className="mb-3 text-sm text-muted-foreground">No material cash, sales, or product-quantity discrepancy was detected.</p>}
      <label className="flex items-start gap-2 text-sm"><input type="checkbox" className="mt-1" checked={confirmationAcknowledged} onChange={event => setConfirmationAcknowledged(event.target.checked)} /><span>I reviewed the report and the reconciliation information shown above.</span></label>
      {hasMaterialWarnings && <label className="mt-3 block text-sm font-medium">Explanation for material discrepancies <span className="text-destructive">· required</span><textarea value={confirmationExplanation} onChange={event => setConfirmationExplanation(event.target.value)} rows={3} maxLength={2000} className="mt-1 w-full rounded-md border bg-background p-3 text-sm font-normal" placeholder="Explain the cash shortage, reconciliation difference, or missing product quantities." /></label>}
      <div className="mt-3 flex flex-wrap gap-2"><Button disabled={!confirmationAcknowledged || confirmation.isPending || (hasMaterialWarnings && confirmationExplanation.trim().length < 3)} onClick={() => confirmation.mutate()}>{confirmation.isPending ? 'Confirming…' : 'Confirm Report'}</Button><Button type="button" variant="outline" disabled={confirmation.isPending} onClick={() => { setShowConfirmation(false); setConfirmationAcknowledged(false); setConfirmationExplanation(''); }}>Cancel</Button></div>
    </DashboardPanel>}

    <section className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-6">
      <ModuleMetric label="Net reported sales" value={money(report.reported_sales_total)} detail="Payment totals less returns and discounts" />
      <ModuleMetric label="Gross product sales" value={money(report.gross_product_sales)} detail={`${report.total_quantity_sold ?? 0} units recorded`} />
      <ModuleMetric label="Sales reconciliation" value={money(report.sales_reconciliation_difference)} detail={`Payments ${money(report.total_recorded_payments)}`} />
      <ModuleMetric label="Total expenses" value={money(report.total_expenses)} detail={`Drawer cash ${money(report.drawer_cash_expenses)}`} />
      <ModuleMetric label="Expected cash" value={money(report.expected_closing_cash)} />
      <ModuleMetric label="Counted cash" value={money(report.counted_closing_cash)} />
    </section>

    {variance != null && <div className={`rounded-lg border p-3 text-sm ${variance === 0 ? 'border-emerald-300 bg-emerald-50 text-emerald-950' : variance < 0 ? 'border-red-300 bg-red-50 text-red-950' : 'border-amber-300 bg-amber-50 text-amber-950'}`}><b>{variance === 0 ? 'Balanced' : variance < 0 ? 'Cash shortage requiring verification' : 'Cash overage requiring verification'}:</b> {money(report.cash_variance)}{report.cashier_explanation && <p className="mt-1 text-xs">Cashier explanation: {report.cashier_explanation}</p>}<p className="mt-1 text-xs">A variance is an accounting exception and is not evidence of theft.</p></div>}

    <section className="grid gap-4 xl:grid-cols-2">
      <DashboardPanel title="Product and inventory breakdown" description="Manual report lines are not POS transactions and do not apply inventory deductions.">
        {report.product_sales?.length ? <div className="space-y-2">{report.product_sales.map(line => <div key={line.id} className="rounded-md border p-3"><div className="flex flex-wrap items-start justify-between gap-3"><div><p className="text-sm font-medium">{line.product_name_snapshot || line.product_name}</p><p className="mt-1 text-xs text-muted-foreground">KG {line.kg ?? '—'} · {line.quantity_sold} sold · {money(line.unit_price)} each</p></div><b className={`text-sm tabular-nums ${Number(line.quantity_sold) < 0 ? 'text-destructive' : ''}`}>{money(line.line_total)}</b></div>{line.inventory_counted && <div className="mt-3 grid grid-cols-2 gap-x-4 gap-y-1 border-t pt-2 text-xs sm:grid-cols-4"><span>Beginning: {line.beginning_qty}</span><span>Produced: {line.produced_qty}</span><span>Pull-outs: {line.pull_out_qty}</span><span>Delivery out: {line.delivery_out_qty}</span><span>Returns in: {line.returns_in_qty}</span><span>Ending balance: {line.ending_balance}</span><span>Available: {Number(line.beginning_qty) + Number(line.produced_qty) + Number(line.returns_in_qty) - Number(line.pull_out_qty) - Number(line.delivery_out_qty)}</span><span>Opening source: {label(line.opening_stock_source)}</span></div>}{line.opening_stock_explanation && <p className="mt-2 text-xs text-muted-foreground">Opening stock note: {line.opening_stock_explanation}</p>}{line.source_remarks && <p className="mt-2 text-xs"><b>Source remarks:</b> {line.source_remarks}</p>}{line.discrepancy_explanation && <p className="mt-2 text-xs text-amber-800">Discrepancy: {line.discrepancy_explanation}</p>}</div>)}</div> : <p className="text-sm text-muted-foreground">No product sales recorded.</p>}
        <div className="mt-3 flex justify-between border-t pt-3 text-sm"><span>Total Shift Sales</span><b className="tabular-nums">{money(report.gross_product_sales)}</b></div>
      </DashboardPanel>
      {report.sales_image && <DashboardPanel title="Sales image attachment" description={report.sales_image.file_name}>{salesImageQuery.isLoading ? <p className="text-sm text-muted-foreground">Loading attached image…</p> : salesImageUrl ? <img src={salesImageUrl} alt={`Attached ${report.sales_image.file_name}`} className="max-h-[520px] w-full rounded object-contain" /> : <div className="text-sm text-destructive">Could not load this report attachment. <Button size="sm" variant="outline" onClick={() => salesImageQuery.refetch()}>Retry</Button></div>}</DashboardPanel>}
      <DashboardPanel title="Sales and cash" description="Payment totals are manually reported shift summaries, not POS transactions.">
        <div className="grid grid-cols-2 gap-2 text-sm">{[['Cash sales',report.cash_sales],['GCash sales',report.gcash_sales],['Maya sales',report.maya_sales],['Card sales',report.card_sales],['Bank transfer',report.bank_transfer_sales],['Other non-cash',report.other_non_cash_sales],['Refunds / returns',report.refunds],['Discounts',report.discounts],['Cash refunds paid',report.cash_refunds_paid],['Opening float',report.opening_cash]].map(([name,value]) => <div key={name} className="flex justify-between gap-2 border-b py-1.5"><span className="text-muted-foreground">{name}</span><b className="tabular-nums">{money(value)}</b></div>)}</div>
        <div className="mt-4 flex flex-wrap gap-3 text-xs text-muted-foreground"><span>Started: {report.shift_started_at ? new Intl.DateTimeFormat(undefined,{dateStyle:'medium',timeStyle:'short',timeZone:'Asia/Manila'}).format(new Date(report.shift_started_at)) : 'Not recorded'}</span><span>Ended: {report.shift_ended_at ? new Intl.DateTimeFormat(undefined,{dateStyle:'medium',timeStyle:'short',timeZone:'Asia/Manila'}).format(new Date(report.shift_ended_at)) : 'Not recorded'}</span><span>Submitted: {report.submitted_at ? new Intl.DateTimeFormat(undefined,{dateStyle:'medium',timeStyle:'short',timeZone:'Asia/Manila'}).format(new Date(report.submitted_at)) : 'Not submitted'}</span></div>
        {report.notes && <p className="mt-3 whitespace-pre-wrap text-sm text-muted-foreground">{report.notes}</p>}
      </DashboardPanel>
      <DashboardPanel title="Expenses" description="Drawer expenses are included in the cash calculation; non-cash expenses are not.">
        {report.expenses?.length ? <div className="space-y-2">{report.expenses.map(expense => <div key={expense.id} className="rounded-md border p-3"><div className="flex justify-between gap-3"><span className="text-sm font-medium">{expense.description}</span><b className="text-sm tabular-nums">{money(expense.amount)}</b></div><p className="mt-1 text-xs capitalize text-muted-foreground">{label(expense.category)} · {label(expense.payment_method)} · {label(expense.payment_source)}</p>{expense.notes && <p className="mt-1 text-xs">{expense.notes}</p>}</div>)}</div> : <p className="text-sm text-muted-foreground">No expenses recorded.</p>}
      </DashboardPanel>
      <DashboardPanel title="Cash movements" description="Movements remain separate from expenses.">
        {report.cash_movements?.length ? <div className="space-y-2">{report.cash_movements.map(movement => <div key={movement.id} className="flex justify-between gap-3 rounded-md border p-3"><div><p className="text-sm font-medium">{movement.description}</p><p className="mt-1 text-xs capitalize text-muted-foreground">{label(movement.movement_type)}</p></div><b className="text-sm tabular-nums">{money(movement.amount)}</b></div>)}</div> : <p className="text-sm text-muted-foreground">No other cash movements recorded.</p>}
      </DashboardPanel>
      <DashboardPanel title="Sales adjustments" description="Additions and deductions are separate from discounts and refunds.">
        {report.sales_adjustments?.length ? <div className="space-y-2">{report.sales_adjustments.map(adjustment => <div key={adjustment.id} className="flex justify-between gap-3 rounded-md border p-3"><div><p className="text-sm font-medium">{adjustment.description}</p><p className="mt-1 text-xs capitalize text-muted-foreground">{adjustment.direction}</p></div><b className="text-sm tabular-nums">{money(adjustment.amount)}</b></div>)}</div> : <p className="text-sm text-muted-foreground">No additional sales adjustments recorded.</p>}
      </DashboardPanel>
    </section>

    {isReviewer && <DashboardPanel title="Owner review actions" description="The reporter cannot approve their own report. Status transitions and decisions are recorded in history.">
      <div className="flex flex-wrap gap-2">{canStartReview && <Button onClick={() => update.mutate('review')} disabled={update.isPending}><Clock3 className="mr-2 h-4 w-4" />{update.isPending ? 'Updating…' : 'Begin review'}</Button>}{canApprove && <Button onClick={() => update.mutate('approve')} disabled={update.isPending}><CheckCircle2 className="mr-2 h-4 w-4" />Approve report</Button>}</div>
      {(canRequestCorrection || canReject) && <div className="mt-4 space-y-2"><label className="block text-sm font-medium">Reviewer reason {canRequestCorrection && '· required for correction'}</label><textarea value={reason} onChange={event => setReason(event.target.value)} rows={3} maxLength={2000} className="w-full rounded-md border bg-background p-3 text-sm" placeholder="Explain what needs correction or why the report is rejected." /><div className="flex flex-wrap gap-2">{canRequestCorrection && <Button variant="outline" disabled={update.isPending || reason.trim().length < 3} onClick={() => update.mutate('correction')}><RotateCcw className="mr-2 h-4 w-4" />{report.status === 'approved' ? 'Request amendment' : 'Request correction'}</Button>}{canReject && <Button variant="destructive" disabled={update.isPending || reason.trim().length < 3} onClick={() => update.mutate('reject')}><XCircle className="mr-2 h-4 w-4" />Reject with reason</Button>}</div></div>}
    </DashboardPanel>}

    <DashboardPanel title="Revision and approval history" description="Submitted and approved snapshots are retained when a correction or amendment is requested.">
      {historyQuery.isLoading ? <p className="text-sm text-muted-foreground">Loading history…</p> : historyQuery.isError ? <div className="text-sm text-destructive">Could not load report history. <Button size="sm" variant="outline" onClick={() => historyQuery.refetch()}>Retry</Button></div> : <div className="space-y-4">
        {historyQuery.data?.revisions?.length > 0 && <div className="space-y-2">{historyQuery.data.revisions.map(revision => <details key={revision.id} className="rounded-lg border p-3"><summary className="cursor-pointer text-sm font-medium">Revision {revision.revision} · {revision.snapshot_kind} · {revision.author?.full_name} · {formatManilaHistoryTimestamp(revision.submitted_at)}</summary><pre className="mt-3 max-h-72 overflow-auto whitespace-pre-wrap rounded bg-muted/50 p-3 text-[11px]">{JSON.stringify(revision.snapshot, null, 2)}</pre></details>)}</div>}
        <ol className="space-y-3">{(historyQuery.data?.events || []).map(event => <li key={event.id} className="flex gap-3 border-l-2 border-border pl-3"><FileText className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" /><div><p className="text-sm font-medium">{historyActionLabel(event.action)} · {event.actor?.full_name}{event.self_confirmed && <Badge variant="outline" className="ml-2">Self-confirmed</Badge>}</p><p className="text-xs text-muted-foreground">{formatManilaHistoryTimestamp(getAuditEventTimestamp(event).value)} · {event.from_status ? `${reportStatusLabel(event.from_status)} → ` : ''}{reportStatusLabel(event.to_status)}{event.confirmed_by && event.confirmed_at ? ` · confirmed by ${event.actor?.full_name || event.confirmed_by}` : ''}</p>{event.note && <p className="mt-1 whitespace-pre-wrap text-sm">{event.note}</p>}</div></li>)}</ol>
        {!historyQuery.data?.events?.length && <p className="text-sm text-muted-foreground">No history is available.</p>}
      </div>}
    </DashboardPanel>
  </main>;
}

