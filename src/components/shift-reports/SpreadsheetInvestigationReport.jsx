import { useEffect, useMemo, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { api } from '@/api/client';
import { AlertTriangle, ArrowDownRight, ArrowUpRight, Check, ChevronLeft, ChevronRight, ClipboardCheck, ExternalLink, LoaderCircle, RefreshCw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import SpreadsheetFindingValues from './SpreadsheetFindingValues';
import { formatImportedSourceDate } from './ImportedSourceRowDetails';

const money = value => value == null ? 'Not available' : new Intl.NumberFormat('en-PH', { style: 'currency', currency: 'PHP' }).format(Number(value));
const statuses = ['Open','Under Review','Explained','Resolved','Unresolved'];
const severityStyles = { high: 'border-red-300 bg-red-50 text-red-900', medium: 'border-amber-300 bg-amber-50 text-amber-900', low: 'border-sky-300 bg-sky-50 text-sky-900', info: 'border-slate-300 bg-slate-50 text-slate-800' };
export const getUniqueFindingSourceRowIds = finding => [...new Set([finding?.sourceRowId, ...(finding?.sourceRowIds || [])].filter(Boolean))];
export const getBulkAcknowledgmentErrorMessage = error => error?.status === 500 || error?.message === 'Internal server error'
  ? 'Could not acknowledge all findings. Refresh the report to verify their current status before retrying.'
  : error?.message || 'Could not acknowledge all findings. Refresh the report to verify their current status before retrying.';

export function AcknowledgeFindingsDialogContent({ counts, sourceFileName, branchName, busy = false, error = '', onCancel, onConfirm }) {
  return <div className="space-y-4">
    <DialogHeader className="space-y-3 text-left">
      <div className="flex h-11 w-11 items-center justify-center rounded-full border border-orange-200 bg-orange-50 text-primary"><ClipboardCheck className="h-5 w-5" /></div>
      <div><DialogTitle className="font-sora text-xl">Acknowledge Investigation Findings</DialogTitle><DialogDescription className="mt-2">This action records that the findings have been reviewed.</DialogDescription></div>
      <div className="space-y-1 rounded-lg border bg-slate-50 px-3 py-2 text-sm"><p className="truncate font-medium text-foreground" title={sourceFileName}>{sourceFileName || 'Imported workbook'}</p><p className="text-xs text-muted-foreground">{branchName || 'Assigned branch'}</p></div>
    </DialogHeader>
    <div className="grid grid-cols-2 gap-2 sm:grid-cols-4" aria-label="Unresolved finding severity summary">
      {[['Total', counts?.totalUnresolved], ['High', counts?.highSeverity], ['Medium', counts?.mediumSeverity], ['Low', counts?.lowSeverity]].map(([label, value], index) => <div key={label} className={`rounded-lg border px-3 py-2.5 ${index === 0 ? 'border-orange-200 bg-orange-50' : 'bg-white'}`}><p className="text-xs text-muted-foreground">{label === 'Total' ? 'Total findings' : `${label} severity`}</p><p className="mt-1 text-xl font-semibold tabular-nums text-foreground">{value ?? '—'}</p></div>)}
    </div>
    <p className="rounded-lg border border-orange-100 bg-orange-50/60 p-3 text-sm leading-relaxed text-slate-700">Acknowledgment records that these findings have been reviewed. It does not resolve the discrepancies or confirm Shift Reports.</p>
    {error && <p role="alert" className="rounded border border-red-300 bg-red-50 p-2 text-sm text-red-900">{error}</p>}
    <DialogFooter className="gap-2 sm:gap-2">
      <Button type="button" variant="outline" onClick={onCancel} disabled={busy}>Cancel</Button>
      <Button type="button" className="bg-orange-600 text-white hover:bg-orange-700" onClick={onConfirm} disabled={busy || !counts}>{busy && <LoaderCircle className="h-4 w-4 animate-spin" />}{busy ? 'Acknowledging…' : `Acknowledge ${counts?.totalUnresolved ?? 0} Findings`}</Button>
    </DialogFooter>
  </div>;
}

export default function SpreadsheetInvestigationReport({ jobId, investigation, refreshVersion = 0, onViewRow, onFindingUpdated, initialFindingId = '', readOnlyReview = false, canAcknowledge = false, sourceFileName = '', branchName = '' }) {
  const [filters, setFilters] = useState(() => {
    try { return { date: '', shift: '', product: '', severity: '', includeInactive: false, ...JSON.parse(sessionStorage.getItem(`crustos-investigation-filters:${jobId}`) || '{}') }; }
    catch { return { date: '', shift: '', product: '', severity: '', includeInactive: false }; }
  });
  const [page, setPage] = useState(0);
  const [result, setResult] = useState(null);
  const [selected, setSelected] = useState(null);
  const [events, setEvents] = useState([]);
  const [status, setStatus] = useState('Open');
  const [note, setNote] = useState('');
  const [evidence, setEvidence] = useState('');
  const [busy, setBusy] = useState(false);
  const [acknowledging, setAcknowledging] = useState(false);
  const [error, setError] = useState('');
  const restoredJobs=useRef(new Set());
  const acknowledgmentInFlight = useRef(false);
  const queryClient = useQueryClient();
  const [visibleSourceTargets, setVisibleSourceTargets] = useState(20);
  const [notice, setNotice] = useState('');
  const [acknowledgmentOpen, setAcknowledgmentOpen] = useState(false);
  const limit = 30;

  const loadFindings = async (nextPage = page, nextFilters = filters) => {
    if (!jobId) return;
    setBusy(true); setError('');
    try {
      const data = await api.spreadsheetImport.findings(jobId, { offset: nextPage * limit, limit,
        ...(nextFilters.date ? { date: nextFilters.date } : {}), ...(nextFilters.shift ? { shift: nextFilters.shift } : {}),
        ...(nextFilters.product ? { product: nextFilters.product } : {}), ...(nextFilters.severity ? { severity: nextFilters.severity } : {}),
        ...(nextFilters.includeInactive ? { includeInactive: true } : {}) });
      setResult(data);
    } catch (cause) { setError(cause.message || 'Could not load investigation findings.'); }
    finally { setBusy(false); }
  };

  useEffect(() => {
    let nextFilters=filters;
    try { nextFilters={...filters,...JSON.parse(sessionStorage.getItem(`crustos-investigation-filters:${jobId}`)||'{}')}; setFilters(nextFilters); } catch { /* keep in-memory filters */ }
    setPage(0); setSelected(null); setEvents([]); setError(''); loadFindings(0,nextFilters);
  }, [jobId,refreshVersion]);
  useEffect(() => { if (!jobId) return; sessionStorage.setItem(`crustos-investigation-filters:${jobId}`, JSON.stringify(filters)); }, [jobId, filters]);
  useEffect(() => {
    if (!jobId || !result) return;
    const savedFindingId = initialFindingId || sessionStorage.getItem(`crustos-investigation-selected:${jobId}`);
    const restoreKey = `${jobId}:${savedFindingId || ''}`;
    if(restoredJobs.current.has(restoreKey))return;
    restoredJobs.current.add(restoreKey);
    if (!savedFindingId) return;
    (async () => {
      try {
        const detail = await api.spreadsheetImport.finding(jobId, savedFindingId);
        setSelected(detail.finding); setEvents(detail.events || []); setStatus(detail.finding.status || 'Open');
        if (detail.finding.sourceRowId) await onViewRow(detail.finding, detail.finding.sourceRowId, { restore: true });
      } catch { setError('The saved investigation target is no longer available. Select a finding from the current report.'); }
    })();
  }, [jobId, result, initialFindingId]);

  const findings = result?.findings || investigation?.findings || [];
  const summary = result?.summary || investigation?.summary || { findingCount: 0, countsByCategory: {}, countsBySeverity: {} };
  const ai = result?.ai || investigation?.ai;
  const aiNarrative = result?.aiNarrative || investigation?.aiNarrative;
  const total = result?.total ?? investigation?.findings?.length ?? summary.findingCount ?? 0;
  const pageCount = Math.max(1, Math.ceil(total / limit));
  const categorySummary = useMemo(() => Object.entries(summary.countsByCategory || {}).sort((a,b) => b[1]-a[1]), [summary]);

  const openFinding = async finding => {
    setSelected(finding); setStatus(finding.status || 'Open'); setNote(''); setEvidence(''); setEvents([]); setError('');setVisibleSourceTargets(20);
    sessionStorage.setItem(`crustos-investigation-selected:${jobId}`, finding.id);
    try { const detail = await api.spreadsheetImport.finding(jobId, finding.id); setSelected(detail.finding); setEvents(detail.events || []); setStatus(detail.finding.status || 'Open'); }
    catch (cause) { setError(cause.message || 'Could not load finding history.'); }
  };

  const viewRow = async (finding, sourceRowId = finding.sourceRowId) => {
    if (!sourceRowId) return;
    sessionStorage.setItem(`crustos-investigation-selected:${jobId}`, finding.id);
    await onViewRow(finding, sourceRowId);
  };

  const changePage = async next => {
    const pageCount = Math.max(1, Math.ceil((result?.total || 0) / limit));
    const target = Math.max(0, Math.min(pageCount - 1, next));
    setPage(target); await loadFindings(target);
  };

  const moveSelection = async direction => {
    if (!selected || !findings.length || ![-1,1].includes(direction)) return;
    const currentIndex = findings.findIndex(item => item.id === selected.id);
    let target=findings[currentIndex+direction];
    if(!target&&((direction>0&&result?.hasMore)||(direction<0&&page>0))){
      const targetPage=page+direction;
      const params={offset:targetPage*limit,limit,...(filters.date?{date:filters.date}:{}),...(filters.shift?{shift:filters.shift}:{}),...(filters.product?{product:filters.product}:{}),...(filters.severity?{severity:filters.severity}:{}),...(filters.includeInactive?{includeInactive:true}:{})};
      const next=await api.spreadsheetImport.findings(jobId,params);setPage(targetPage);setResult(next);target=direction>0?next.findings[0]:next.findings.at(-1);
    }
    if (target) {
      await openFinding(target);
      const sourceRowId=target.sourceRowId||target.sourceRowIds?.[0];
      if(sourceRowId) await viewRow(target,sourceRowId);
    }
  };

  const selectedIndex = findings.findIndex(item => item.id === selected?.id);
  const canMovePrevious = selectedIndex > 0 || (selectedIndex === 0 && page > 0);
  const canMoveNext = (selectedIndex >= 0 && selectedIndex < findings.length - 1) || (selectedIndex === findings.length - 1 && result?.hasMore);

  const saveReview = async event => {
    event.preventDefault(); if (!selected || readOnlyReview) return;
    setBusy(true); setError('');
    try {
      const body = { status, ...(note.trim() ? { note: note.trim() } : {}), ...(evidence.trim() ? { supportingEvidence: evidence.trim() } : {}) };
      const saved = await api.spreadsheetImport.updateFinding(jobId, selected.id, body);
      setSelected(saved.finding); setNote(''); setEvidence('');
      const detail = await api.spreadsheetImport.finding(jobId, selected.id); setEvents(detail.events || []);
      await queryClient.invalidateQueries({ queryKey: ['branch-dashboard'] });
      await loadFindings(); onFindingUpdated?.(saved.finding);
    } catch (cause) { setError(cause.message || 'Could not save investigation review.'); }
    finally { setBusy(false); }
  };

  const acknowledgeAll = async () => {
    if (acknowledgmentInFlight.current || !canAcknowledge || !jobId || !result?.unresolvedSummary) return;
    acknowledgmentInFlight.current = true;
    setAcknowledging(true); setError(''); setNotice('');
    try {
      const saved = await api.spreadsheetImport.acknowledgeAllFindings(jobId);
      await loadFindings(0);
      if (selected) {
        const detail = await api.spreadsheetImport.finding(jobId, selected.id);
        setSelected(detail.finding); setEvents(detail.events || []);
      }
      await queryClient.invalidateQueries({ queryKey: ['branch-dashboard'] });
      setAcknowledgmentOpen(false);
      setNotice(saved.newlyAcknowledged
        ? `${saved.newlyAcknowledged} finding(s) acknowledged. Unresolved findings remain available for review.`
        : 'No new findings needed acknowledgment. Previously acknowledged findings remain unchanged.');
    } catch (cause) { setError(getBulkAcknowledgmentErrorMessage(cause)); }
    finally { acknowledgmentInFlight.current = false; setAcknowledging(false); }
  };

  return <section id={`investigation-report-${jobId}`} aria-label="Bakery investigation report" className="space-y-3 rounded-lg border border-primary/25 bg-background p-4">
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div><h3 className="flex items-center gap-2 text-lg font-semibold"><AlertTriangle className="h-5 w-5 text-amber-600" />{result?.title || investigation?.title || 'CRUSTOS AI — Bakery Investigation Report'}</h3>
        <p className="mt-1 max-w-4xl text-sm text-muted-foreground">{result?.executiveSummary || investigation?.executiveSummary || 'Deterministic checks are being prepared.'}</p>
        {ai?.status==='analyzed'&&aiNarrative&&<p className="mt-1 max-w-4xl rounded bg-emerald-50 p-2 text-sm text-emerald-950"><b>Groq interpretation · unverified narrative:</b> {aiNarrative}</p>}
      </div>
      <div className="flex flex-wrap gap-2">{canAcknowledge && !readOnlyReview && <Button type="button" size="sm" variant="outline" onClick={() => { setError(''); setNotice(''); setAcknowledgmentOpen(true); }} disabled={busy || acknowledging || !result?.unresolvedSummary}><Check className="mr-2 h-3.5 w-3.5" />Acknowledge All</Button>}<Button type="button" size="sm" variant="outline" onClick={() => loadFindings(0)} disabled={busy || acknowledging}><RefreshCw className="mr-2 h-3.5 w-3.5" />Refresh findings</Button></div>
    </div>
    <Dialog open={acknowledgmentOpen} onOpenChange={open => { if (!acknowledgmentInFlight.current) setAcknowledgmentOpen(open); }}>
      <DialogContent className="max-h-[90vh] w-[calc(100%-2rem)] max-w-lg overflow-y-auto rounded-xl border-border bg-white p-5 shadow-xl sm:p-6">
        <AcknowledgeFindingsDialogContent counts={result?.unresolvedSummary} sourceFileName={sourceFileName} branchName={branchName} busy={acknowledging} error={error} onCancel={() => setAcknowledgmentOpen(false)} onConfirm={acknowledgeAll} />
      </DialogContent>
    </Dialog>
    <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-5">
      <div className="rounded border p-2"><p className="text-xs text-muted-foreground">Actionable findings</p><p className="text-xl font-semibold">{summary.findingCount || 0}</p></div>
      {['high','medium','low','info'].map(level => <div key={level} className="rounded border p-2"><p className="text-xs capitalize text-muted-foreground">{level} priority</p><p className="text-xl font-semibold">{summary.countsBySeverity?.[level] || 0}</p></div>)}
    </div>
    <div className="flex flex-wrap gap-1.5" aria-label="Finding categories">{categorySummary.map(([category,count]) => <span key={category} className="rounded-full bg-muted px-2 py-1 text-xs">{category.replaceAll('_',' ')} · {count}</span>)}</div>
    <div className={`rounded border p-2 text-xs ${ai?.status === 'analyzed' ? 'border-emerald-300 bg-emerald-50 text-emerald-900' : 'border-amber-300 bg-amber-50 text-amber-950'}`}>
      {ai?.status === 'analyzed' ? `Groq explanations · ${ai.model} · ${ai.explainedFindingCount} findings explained${ai.requestId ? ` · request ${ai.requestId}` : ''}. Calculations and source references are deterministic.` : `Deterministic findings only · ${ai?.message || 'Groq did not provide explanations.'}${ai?.errorCode ? ` (${ai.errorCode})` : ''}`}
    </div>

    <form className="grid gap-2 rounded border bg-muted/20 p-2 sm:grid-cols-2 xl:grid-cols-6" onSubmit={event => { event.preventDefault(); setPage(0); loadFindings(0); }}>
      <label className="text-xs font-medium">Date<input type="date" value={filters.date} onChange={event=>setFilters(current=>({...current,date:event.target.value}))} className="mt-1 h-9 w-full rounded border bg-background px-2 text-sm" /></label>
      <label className="text-xs font-medium">Shift<select value={filters.shift} onChange={event=>setFilters(current=>({...current,shift:event.target.value}))} className="mt-1 h-9 w-full rounded border bg-background px-2 text-sm"><option value="">All shifts</option><option value="morning">Morning</option><option value="night">Night</option></select></label>
      <label className="text-xs font-medium">Product<input value={filters.product} onChange={event=>setFilters(current=>({...current,product:event.target.value}))} className="mt-1 h-9 w-full rounded border bg-background px-2 text-sm" /></label>
      <label className="text-xs font-medium">Severity<select value={filters.severity} onChange={event=>setFilters(current=>({...current,severity:event.target.value}))} className="mt-1 h-9 w-full rounded border bg-background px-2 text-sm"><option value="">All levels</option>{['high','medium','low','info'].map(item=><option key={item} value={item}>{item}</option>)}</select></label>
      <label className="flex items-center gap-2 text-xs font-medium"><input type="checkbox" checked={filters.includeInactive} onChange={event=>setFilters(current=>({...current,includeInactive:event.target.checked}))} />Include inactive findings</label>
      <Button type="submit" size="sm" variant="outline" className="self-end" disabled={busy}>Apply filters</Button>
    </form>

    {error && <p role="alert" className="rounded border border-red-300 bg-red-50 p-2 text-sm text-red-900">{error}</p>}
    {notice && <p role="status" className="rounded border border-emerald-300 bg-emerald-50 p-2 text-sm text-emerald-900">{notice}</p>}
    <div className="space-y-2">
      {findings.map(finding => {
        const linkedRows = finding.source?.supportingRows || [];
        const rowIds = getUniqueFindingSourceRowIds(finding);
        return <article key={finding.id} className={`rounded-md border p-3 ${selected?.id===finding.id?'ring-2 ring-primary':''}`}>
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div className="min-w-0 flex-1"><div className="flex flex-wrap items-center gap-2"><span className={`rounded-full border px-2 py-0.5 text-xs font-medium ${severityStyles[finding.severity]||severityStyles.info}`}>{finding.severity}</span><span className="text-xs text-muted-foreground">{finding.category.replaceAll('_',' ')} · {finding.status||'Open'}{finding.active===false?' · no longer reproduced':''}</span>{finding.acknowledgment?.acknowledgedAt&&<span className="rounded-full border border-blue-300 bg-blue-50 px-2 py-0.5 text-xs text-blue-900">Acknowledged</span>}</div>
              <h4 className="mt-1 font-semibold">{finding.productName || finding.title}</h4><p className="text-xs text-muted-foreground">{finding.branchName || 'Selected bakery'}{finding.businessDate?` · ${finding.businessDate}`:''}{finding.shiftType?` · ${finding.shiftType} shift`:''}</p>
              <p className="mt-1 text-sm">{finding.explanation}</p><p className="mt-1 text-xs">Deterministic finding{finding.severityReason?` · ${finding.severityReason}`:''}</p>
              {finding.aiInterpretation&&<p className="mt-1 rounded bg-emerald-50 p-2 text-xs text-emerald-950"><b>Groq interpretation · hypotheses only:</b> {finding.aiInterpretation}</p>}
              {finding.source?.sheet && <p className="mt-1 text-xs font-medium">Source: {finding.source.sheet}, row {finding.source.row}{finding.source.cells&&Object.entries(finding.source.cells).filter(([,cell])=>cell).map(([field,cell])=>` · ${field} ${cell}`).join('')}</p>}
              {finding.difference!=null && <p className="mt-1 text-xs">Difference: {finding.difference}{finding.estimatedValue?` · estimated record value ${money(finding.estimatedValue.amount)} (${finding.estimatedValue.label})`:''}</p>}
            </div>
            <Button type="button" size="sm" variant="outline" onClick={()=>openFinding(finding)}>Inspect finding</Button>
          </div>
          {(finding.possibleExplanations?.length>0||finding.aiPossibleHypotheses?.length>0)&&<details className="mt-2 text-xs"><summary className="cursor-pointer font-medium">Possible explanations and checks</summary>{finding.possibleExplanations?.length>0&&<p className="mt-1">Deterministic review prompts: {finding.possibleExplanations.join(' · ')}</p>}{finding.aiPossibleHypotheses?.length>0&&<p className="mt-1">Groq hypotheses, not verified: {finding.aiPossibleHypotheses.join(' · ')}</p>}<p className="mt-1">Recommended: {[...(finding.recommendedActions||[]),...(finding.aiRecommendedChecks||[])].join(' · ')}</p></details>}
          {rowIds.length>0&&<div className="mt-2 flex flex-wrap gap-2">{rowIds.slice(0,visibleSourceTargets).map((sourceRowId,index)=>{const source=linkedRows.find(item=>item.sourceRowId===sourceRowId);const sourceRow=source|| (finding.sourceRowId===sourceRowId?finding.source:null);const product=sourceRow?.productName||finding.productName;const label=`View affected row${product?` · ${product}`:''}${sourceRow?.sheet?` · ${sourceRow.sheet}`:''}${sourceRow?.row?` row ${sourceRow.row}`:` · source ${index+1}`}`;return <Button key={sourceRowId} type="button" size="sm" variant="secondary" aria-label={label} onClick={()=>viewRow(finding,sourceRowId)}><ExternalLink className="mr-1.5 h-3.5 w-3.5" />{label}</Button>;})}{rowIds.length>visibleSourceTargets&&<Button type="button" size="sm" variant="ghost" onClick={()=>setVisibleSourceTargets(count=>count+20)}>Show next {Math.min(20,rowIds.length-visibleSourceTargets)} source rows</Button>}</div>}
          {finding.grouped&&rowIds.length===0&&<p className="mt-2 text-xs text-muted-foreground">This is a shift-level finding with no product-row target. Review the source coverage and shift totals.</p>}
        </article>;
      })}
      {!busy&&!findings.length&&<p className="rounded border border-dashed p-4 text-sm text-muted-foreground">No findings match these filters.</p>}
    </div>
    <div className="flex items-center justify-between gap-3 text-xs"><span>{total} matching findings · page {page+1} of {pageCount}</span><div className="flex gap-2"><Button type="button" size="sm" variant="outline" disabled={busy||page===0} onClick={()=>changePage(page-1)}><ChevronLeft className="mr-1 h-4 w-4" />Previous</Button><Button type="button" size="sm" variant="outline" disabled={busy||!result?.hasMore} onClick={()=>changePage(page+1)}>Next<ChevronRight className="ml-1 h-4 w-4" /></Button></div></div>

    {selected&&<section aria-label="Selected investigation finding" className="space-y-3 rounded-md border-2 border-primary/30 bg-primary/5 p-3">
      <div className="flex flex-wrap items-center justify-between gap-2"><div><h4 className="font-semibold">Finding details · {selected.productName||selected.title}</h4><p className="text-xs text-muted-foreground">{selected.businessDate?formatImportedSourceDate(selected.businessDate):'Date unavailable'} · {selected.shiftType||'Shift-wide'}{selected.source?.sheet?` · ${selected.source.sheet}, row ${selected.source.row}`:''}</p></div><Button type="button" size="sm" variant="ghost" onClick={()=>{setSelected(null);sessionStorage.removeItem(`crustos-investigation-selected:${jobId}`);}}>Back to Investigation</Button></div>
      <p className="text-sm">{selected.explanation}</p>
      <p className="text-xs"><b>Acknowledgment status:</b> {selected.acknowledgment?.acknowledgedAt ? 'Acknowledged' : 'Not acknowledged'}{selected.acknowledgment?.acknowledgedByName ? ` · ${selected.acknowledgment.acknowledgedByName}` : ''}{selected.acknowledgment?.acknowledgedAt ? ` · ${new Date(selected.acknowledgment.acknowledgedAt).toLocaleString()}` : ''}</p>
      {selected.acknowledgment?.acknowledgedAt&&<p className="rounded border border-blue-200 bg-blue-50 p-2 text-xs text-blue-950">Acknowledged by {selected.acknowledgment.acknowledgedByName||'authorized reviewer'} on {new Date(selected.acknowledgment.acknowledgedAt).toLocaleString()}. This finding remains unresolved until marked Resolved.</p>}
      {selected.aiInterpretation&&<p className="rounded bg-emerald-50 p-2 text-sm text-emerald-950"><b>Groq interpretation · hypotheses only:</b> {selected.aiInterpretation}</p>}
      <SpreadsheetFindingValues finding={selected} />
      {selected.source?.supportingRows?.length>0&&<p className="text-xs">Supporting source rows: {selected.source.supportingRows.map(item=>`${item.sheet}, row ${item.row}`).join(' · ')}</p>}
      {selected.estimatedValue&&<p className="text-xs">Estimated value: {money(selected.estimatedValue.amount)} · {selected.estimatedValue.label}</p>}
      {!readOnlyReview && <form className="grid gap-2 md:grid-cols-[180px_1fr_1fr_auto]" onSubmit={saveReview}>
        <label className="text-xs font-medium">Review status<select value={status} onChange={event=>setStatus(event.target.value)} className="mt-1 h-9 w-full rounded border bg-background px-2 text-sm">{statuses.map(item=><option key={item}>{item}</option>)}</select></label>
        <label className="text-xs font-medium">Decision or comment<input value={note} onChange={event=>setNote(event.target.value)} maxLength={1200} className="mt-1 h-9 w-full rounded border bg-background px-2 text-sm" placeholder="Add a review note" /></label>
        <label className="text-xs font-medium">Supporting evidence<input value={evidence} onChange={event=>setEvidence(event.target.value)} maxLength={1200} className="mt-1 h-9 w-full rounded border bg-background px-2 text-sm" placeholder="Record the evidence checked" /></label>
        <Button type="submit" size="sm" className="self-end" disabled={busy}>Save review</Button>
      </form>}
      {readOnlyReview && <p className="rounded border bg-muted p-2 text-xs text-muted-foreground">Read-only Branches oversight. Investigation review actions are limited to the branch’s operational users.</p>}
      <div className="flex flex-wrap items-center gap-2"><Button type="button" size="sm" variant="outline" onClick={()=>moveSelection(-1)} disabled={!canMovePrevious}><ArrowUpRight className="mr-1 h-3.5 w-3.5" />Previous finding</Button><Button type="button" size="sm" variant="outline" onClick={()=>moveSelection(1)} disabled={!canMoveNext}>Next finding<ArrowDownRight className="ml-1 h-3.5 w-3.5" /></Button>
        {getUniqueFindingSourceRowIds(selected).slice(0,20).map((sourceRowId,index)=><Button key={sourceRowId} type="button" size="sm" variant="secondary" onClick={()=>viewRow(selected,sourceRowId)}>View row {index+1}</Button>)}</div>
      <div className="space-y-1 rounded border bg-background p-2"><p className="text-xs font-semibold">Investigation audit history</p>{events.length?events.map(item=><p key={item.id} className="text-xs">{new Date(item.createdAt).toLocaleString()} · {item.actorName||'Authorized reviewer'} · {item.action.replace('spreadsheet_import.investigation.','').replaceAll('_',' ')}{item.details?.toStatus?` · ${item.details.toStatus}`:''}{item.details?.note?` · ${item.details.note}`:''}{item.details?.supportingEvidence?` · Evidence: ${item.details.supportingEvidence}`:''}</p>):<p className="text-xs text-muted-foreground">No status or comment decisions have been recorded yet.</p>}</div>
    </section>}
  </section>;
}

