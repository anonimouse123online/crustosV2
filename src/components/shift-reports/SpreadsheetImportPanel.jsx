import { useEffect, useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { api } from '@/api/client';
import { AlertTriangle, FileSpreadsheet, LoaderCircle, WandSparkles } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { useToast } from '@/components/ui/use-toast';
import SpreadsheetInvestigationReport from './SpreadsheetInvestigationReport';
import ImportedRecordsSummary from './ImportedRecordsSummary';
import { getImportConfirmationBlockers, isImportConfirmationDisabled } from '@/lib/spreadsheet-import-validation';

const money = value => new Intl.NumberFormat('en-PH', { style: 'currency', currency: 'PHP' }).format(Number(value || 0));
const SOURCE_ROW_PAGE_SIZE = 250;
const ACTIVE_SPREADSHEET_JOB_KEY = 'crustos_active_spreadsheet_job';
export const shouldRestoreActiveSpreadsheetJob = status => status === 'review_ready';
export const clearActiveSpreadsheetJob = (jobId, storage = globalThis.localStorage) => {
  if (!jobId || !storage || storage.getItem(ACTIVE_SPREADSHEET_JOB_KEY) !== String(jobId)) return false;
  storage.removeItem(ACTIVE_SPREADSHEET_JOB_KEY);
  return true;
};
export const sourceRowMatchesIdentity = (row, identity) => Boolean(row && identity?.sourceRowId && row.sourceRowId === identity.sourceRowId && row.sourceSheet === identity.sourceSheet && Number(row.sourceRow) === Number(identity.sourceRow));
export const findSourceRowIndex = (rows, identity) => rows.findIndex(row => sourceRowMatchesIdentity(row, identity));
export const getLinkedReportNavigationPath = reportId => reportId ? `/shift-reports/${encodeURIComponent(reportId)}` : null;
export const getSourceRowIdentityKey = ({ jobId, sourceSheet, sourceRow, sourceRowId }) => [jobId, sourceSheet, sourceRow, sourceRowId].map(value => encodeURIComponent(String(value))).join(':');
const sourceRowElementId = identity => `import-source-row-${getSourceRowIdentityKey(identity)}`;
export function HistoricalImportSummary({ sourceRowCount, draftEligibleRowCount, expectedDraftReports, pendingReviewRowCount, unresolvedFindingCount, blockingRecordCount, branchName, disabled = false, importing = false, onImport }) {
  const summaryItems = [
    ['Total source rows', sourceRowCount],
    ['Rows eligible for drafts', draftEligibleRowCount],
    ['Draft reports expected', expectedDraftReports],
    ['Rows retained for review', pendingReviewRowCount],
    ['Unresolved findings', unresolvedFindingCount],
    ['Blocking source rows', blockingRecordCount],
    ['Assigned bakery', branchName || 'Unavailable'],
  ];
  return <section aria-label="Draft Shift Report approval summary" className="space-y-3 rounded-lg border border-primary/30 bg-primary/5 p-4">
    <div><h3 className="font-semibold">Approve All as Draft Shift Reports</h3><p className="mt-1 text-sm text-muted-foreground">Safely matched, valid rows will be saved to unapproved draft reports. Unmapped or invalid rows stay attached to this import as pending review. No catalog products are created, and discrepancy findings remain open for review.</p></div>
    <dl className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">{summaryItems.map(([label, value]) => <div key={label} className="rounded border bg-background p-2"><dt className="text-xs text-muted-foreground">{label}</dt><dd className="mt-1 text-sm font-semibold">{value ?? '—'}</dd></div>)}</dl>
    <p className="text-xs text-muted-foreground">Draft amounts and quantities remain outside approved financial totals, current inventory, POS, and forecasting until the normal Shift Report approval is completed.</p>
    <Button disabled={disabled} onClick={onImport}>{importing ? 'Saving draft Shift Reports…' : 'Approve All as Draft Shift Reports'}</Button>
  </section>;
}

export function SavedDraftApprovalSummary({ sourceRowCount, draftEligibleRowCount, draftReportCount, pendingReviewRowCount, unresolvedFindingCount, blockingRecordCount, branchName, disabled = false, approving = false, onApprove, result }) {
  const summaryItems = [
    ['Total source rows', sourceRowCount],
    ['Rows currently drafted', draftEligibleRowCount],
    ['Draft reports linked', draftReportCount],
    ['Rows still pending review', pendingReviewRowCount],
    ['Unresolved findings', unresolvedFindingCount],
    ['Blocking source rows', blockingRecordCount],
    ['Assigned bakery', branchName || 'Unavailable'],
  ];
  return <section aria-label="Approve all source rows as draft Shift Reports" className="space-y-3 rounded-lg border border-primary/30 bg-primary/5 p-4">
    <div><h3 className="font-semibold">Approve All as Draft Shift Reports</h3><p className="mt-1 text-sm text-muted-foreground">This saves eligible source rows to unapproved drafts and keeps every unresolved row attached to this import as pending review. It never guesses a product match or creates a catalog product. Existing findings stay open and visible to authorized reviewers.</p></div>
    <dl className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">{summaryItems.map(([label, value]) => <div key={label} className="rounded border bg-background p-2"><dt className="text-xs text-muted-foreground">{label}</dt><dd className="mt-1 text-sm font-semibold">{value ?? '—'}</dd></div>)}</dl>
    <p className="text-xs text-muted-foreground">Draft amounts and quantities remain outside approved financial totals, current inventory, POS, and forecasting until the normal Shift Report approval is completed.</p>
    {result && <p role="status" className="rounded border border-emerald-300 bg-emerald-50 p-3 text-sm">Saved {result.draftReportsCreated ?? 0} new draft reports. {result.draftedRowCount ?? 0} rows are linked to drafts; {result.pendingReviewRowCount ?? 0} rows remain pending. {result.unresolvedFindingCount ?? 0} unresolved findings remain open.</p>}
    <Button disabled={disabled || approving} onClick={onApprove}>{approving ? 'Saving draft Shift Reports…' : 'Approve All as Draft Shift Reports'}</Button>
  </section>;
}
const warningLabel = code => ({
  AMBIGUOUS_PRODUCT: 'More than one catalog product matches this name',
  MISSING_SOURCE_QUANTITY: 'Required source value is blank and remains unknown pending review',
  INVALID_SOURCE_QUANTITY: 'Source value is invalid and remains pending review',
  LINE_AMOUNT_MISMATCH: 'Line amount differs from quantity × unit price',
  LINE_AMOUNT_MISSING: 'Source line sales amount is missing and remains unknown pending review',
  DELIVERY_RETURN_REVIEW: 'Delivery/return quantity needs review',
  INVENTORY_MOVEMENT_MISMATCH: 'Stock movement does not reconcile',
  DUPLICATE_PRODUCT_IN_SHIFT: 'Product appears more than once in this shift',
  PRODUCT_PRICE_VARIANCE: 'This product has different prices across the workbook',
}[code] || code.replaceAll('_', ' ').toLowerCase());
const mappingFields = [
  ['businessDate','Business date'],['branchName','Bakery/branch'],['shiftType','Shift'],['productName','Product name'],['kg','Weight (kg)'],
  ['beginningQty','Opening stock'],['producedQty','Production quantity'],['pullOutQty','Pull-out quantity'],['deliveryReturnQty','Delivery/return quantity'],
  ['endingQty','Remaining stock'],['unitPrice','Unit price'],['quantitySold','Quantity sold'],['totalAmount','Total sales'],['remarks','Remarks'],
];

export default function SpreadsheetImportPanel({ user, restoreJobId = '', initialFindingId = '', initialSourceRowId = '', readOnlyReview = false, freshUpload = false }) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [branchId, setBranchId] = useState('');
  const [file, setFile] = useState(null);
  const [preview, setPreview] = useState(null);
  const [busy, setBusy] = useState(false);
  const [visibleRows, setVisibleRows] = useState(25);
  const [approveNewPrices, setApproveNewPrices] = useState(false);
  const [approveManualFallback, setApproveManualFallback] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [approvingDrafts, setApprovingDrafts] = useState(false);
  const [draftApprovalResult, setDraftApprovalResult] = useState(null);
  const [jobProgress, setJobProgress] = useState(null);
  const [manualMapping, setManualMapping] = useState(null);
  const [mappingBusy, setMappingBusy] = useState(false);
  const [mappingApproved, setMappingApproved] = useState(false);
  const [productMappingBusy, setProductMappingBusy] = useState(false);
  const [bulkMappingSelections, setBulkMappingSelections] = useState({});
  const [aiConsent, setAiConsent] = useState(false);
  const [rowSearch, setRowSearch] = useState('');
  const [rowSort, setRowSort] = useState('sourceRow');
  const [filteredRowCount, setFilteredRowCount] = useState(null);
  const [investigationTarget, setInvestigationTarget] = useState(null);
  const [highlightedSourceRowKey, setHighlightedSourceRowKey] = useState('');
  const [rowNavigation, setRowNavigation] = useState(null);
  const [findingRevision, setFindingRevision] = useState(0);
  const { toast } = useToast();
  const confirmedJob = preview?.importJob?.status === 'confirmed';
  const importBlockers = getImportConfirmationBlockers(preview?.warnings || []);
  const canManageImport = ['admin','owner'].includes(user?.role);
  const oversightReadOnly = readOnlyReview || preview?.importJob?.readOnly === true;
  const effectiveReadOnly = oversightReadOnly || !canManageImport;
  const blockingRecordCount = preview?.reviewSummary?.blockingRecordCount ?? importBlockers.affectedRowCount;
  const confirmDisabled = preview ? isImportConfirmationDisabled({
    confirming,
    searchActive: Boolean(rowSearch.trim()),
    requiresPriceApproval: (preview.reviewSummary?.includedNewProductCount ?? preview.distribution.products.count) > 0,
    priceApproved: approveNewPrices,
    requiresManualApproval: !['ai_analyzed','approved_cached_mapping'].includes(preview.ai.status),
    manualApproved: approveManualFallback,
    blockedRowCount: blockingRecordCount,
    jobStatus: preview.importJob.status,
    readOnly: effectiveReadOnly,
  }) : true;
  const historicalImportDisabled = !preview || confirming || effectiveReadOnly || preview.importJob.status !== 'review_ready';
  const importedRecordsQuery = useQuery({
    queryKey: ['spreadsheet-import-records', user?.id, preview?.importJob?.id],
    queryFn: () => api.spreadsheetImport.records(preview.importJob.id),
    enabled: Boolean(confirmedJob && preview?.importJob?.id && !effectiveReadOnly),
    retry: false,
  });
  const productOptionsQuery = useQuery({
    queryKey: ['spreadsheet-import-product-options', preview?.importJob?.id],
    queryFn: () => api.spreadsheetImport.productOptions(preview.importJob.id),
    enabled: Boolean(preview?.importJob?.id && !effectiveReadOnly),
    retry: false,
  });
  const productOptions = productOptionsQuery.data?.products || [];
  const unmappedProductNames = productOptionsQuery.data?.source_product_names || [];
  const selectedBulkMappingCount = unmappedProductNames.filter(item => bulkMappingSelections[item.normalized_name]).length;
  const branchesQuery = useQuery({ queryKey: ['branches', 'spreadsheet-import'], queryFn: () => api.entities.Branch.list('name', 1000) });
  const operationalBranchId = user?.operational_branch_id || user?.operationalBranchId || '';
  const branches = (branchesQuery.data || []).filter(branch => branch.status === 'active' && branch.id === operationalBranchId);
  const chosenBranch = branches.find(branch => branch.id === branchId) || null;
  const importBranchName = branches.find(branch => branch.id === preview?.importJob?.branchId)?.name || chosenBranch?.name || user?.operational_branch_name || preview?.source?.branchName || '';
  const importFileName = preview?.source?.fileName || preview?.importJob?.sourceFileName || '';
  const markSourceExpired = jobId => {
    if (localStorage.getItem(ACTIVE_SPREADSHEET_JOB_KEY) === jobId) localStorage.removeItem(ACTIVE_SPREADSHEET_JOB_KEY);
    setJobProgress({ id: jobId, status: 'source_expired', stage: 'source_expired', progress: 100, errors: { code: 'IMPORT_SOURCE_EXPIRED', message: 'Source file expired — please upload again.' } });
  };

  useEffect(() => {
    if (!branchId && branches.length) {
      const preferred = user?.operational_branch_id || user?.operationalBranchId;
      if (branches.some(branch => branch.id === preferred)) setBranchId(preferred);
    }
  }, [branchId, branches, user?.operational_branch_id, user?.operationalBranchId]);

  const importSummary = useMemo(() => {
    if (!preview) return [];
    const review = preview.reviewSummary;
    return Object.values(preview.distribution).map(module => {
      let count = module.count;
      let matchedCount = module.matchedCount || 0;
      if (module.module === 'Products') {
        count = review?.includedNewProductCount ?? count;
        matchedCount = review?.includedMatchedProductCount ?? matchedCount;
      } else if (module.module === 'Shift Reports') count = review?.includedShiftCount ?? count;
      else if (['Shift Report product lines','Sales and revenue (report-backed)','Historical inventory values'].includes(module.module)) count = review?.includedRowCount ?? count;
      return { module: module.module, count, matchedCount, reason: module.reason };
    });
  }, [preview]);

  const loadMappingRequired = async (jobId, message) => {
    let structure;
    try { structure=await api.spreadsheetImport.structure(jobId); }
    catch (error) { if (error.code === 'IMPORT_SOURCE_EXPIRED') { markSourceExpired(jobId); return null; } throw error; }
    const sheets=Object.fromEntries(structure.sheets.map(sheet=>[sheet.name,{skip:false,headerRow:sheet.headerCandidates[0]?.row||1,fields:{},businessDate:null,shiftType:null}]));
    setManualMapping({jobId,layoutHash:structure.layoutHash,sheets,structure:structure.sheets});
    setJobProgress({id:jobId,status:'mapping_required',stage:'mapping_required',progress:100,errors:{message:message||'Map the workbook columns to continue.'}});
    localStorage.setItem(ACTIVE_SPREADSHEET_JOB_KEY,jobId);
  };

  const completeQueuedJob = async jobId => {
    let detail=await api.spreadsheetImport.get(jobId);
    for(let attempt=0;attempt<1200&&!['review_ready','failed','cancelled','confirmed','mapping_required'].includes(detail.status);attempt+=1){
      setJobProgress(detail);await new Promise(resolve=>setTimeout(resolve,750));detail=await api.spreadsheetImport.get(jobId);
    }
    if(detail.status==='mapping_required') { await loadMappingRequired(jobId,detail.errors?.message); return null; }
    if(detail.errors?.code==='IMPORT_SOURCE_EXPIRED') { markSourceExpired(jobId); return null; }
    if(detail.status!=='review_ready'&&detail.status!=='confirmed') throw new Error(detail.errors?.message||'Import processing did not reach Review Ready. Retry the job.');
    const page=await api.spreadsheetImport.rows(jobId,{offset:0,limit:250});
    const investigationPage=await api.spreadsheetImport.findings(jobId,{offset:0,limit:30});
    setPreview({importJob:{id:jobId,status:detail.status,stage:detail.stage,progress:detail.progress,readOnly:detail.readOnly===true,sourceFileName:detail.sourceFileName,branchId:detail.branchId},source:detail.source,distribution:detail.distribution,ai:detail.ai,investigation:detail.investigation||investigationPage,warnings:detail.warnings,reviewSummary:detail.reviewSummary,rows:page.rows,rowCount:detail.sourceRowCount,rowOffset:0,imported:detail.importResults||null,sourceExpired:detail.sourceExpired===true,previewOnly:true});
    setJobProgress(null);setManualMapping(null);setMappingApproved(false);
    return detail;
  };

  useEffect(() => {
    if (!restoreJobId) return;
    let active = true;
    setBusy(true);
    setPreview(null);
    setJobProgress({ id: restoreJobId, status: 'loading', stage: 'loading', progress: 0 });
    api.spreadsheetImport.get(restoreJobId)
      .then(async detail => {
        if (!active) return;
        if (detail.status === 'review_ready' || detail.status === 'confirmed') {
          await completeQueuedJob(restoreJobId);
          return;
        }
        setJobProgress({ id: restoreJobId, status: detail.status, stage: detail.stage, progress: detail.progress, errors: detail.errors || { message: 'This import is not available for review.' } });
      })
      .catch(error => {
        if (active) setJobProgress({ id: restoreJobId, status: 'unavailable', stage: 'unavailable', progress: 100, errors: { message: error.message || 'Import not found or not authorized.' } });
      })
      .finally(() => { if (active) setBusy(false); });
    return () => { active = false; };
  }, [restoreJobId]);

  const runPreview = async event => {
    event.preventDefault();
    if (!file || !branchId) return;
    setBusy(true); setPreview(null); setInvestigationTarget(null); setVisibleRows(25); setRowSearch(''); setFilteredRowCount(null); setApproveManualFallback(false); setApproveNewPrices(false);
    localStorage.removeItem(ACTIVE_SPREADSHEET_JOB_KEY);
    try {
      setJobProgress({ stage: 'uploading', progress: 0 });
      let result = await api.spreadsheetImport.preview(file, branchId, progress => setJobProgress({stage:'uploading',progress}),aiConsent);
      if (result.importJob?.status === 'queued' || result.importJob?.status === 'processing' || result.importJob?.status==='mapping_required') {
        const jobId=result.importJob.id;localStorage.setItem(ACTIVE_SPREADSHEET_JOB_KEY,jobId);
        if (freshUpload) { navigate('/shift-reports?importMode=1', { replace: true }); return; }
        if(result.importJob.status==='mapping_required') await loadMappingRequired(jobId,result.errors?.message);
        else await completeQueuedJob(jobId);
        return;
      }
      if(result.importJob?.id) {
        localStorage.setItem(ACTIVE_SPREADSHEET_JOB_KEY,result.importJob.id);
        if (freshUpload) { navigate('/shift-reports?importMode=1', { replace: true }); return; }
      }
      setPreview({ ...result, rowOffset: 0 });
      setJobProgress(null);
      if (result.warnings?.length) toast({ title: 'Workbook preview needs review', description: `${result.warnings.length} data checks need attention.` });
      else toast({ title: 'Workbook preview ready', description: 'No records were created.' });
    } catch (error) {
      toast({ title: 'Could not preview workbook', description: error.message, variant: 'destructive' });
    } finally { setBusy(false); }
  };

  const correctRow = async (rowIndex, field, rawValue) => {
    if (effectiveReadOnly) return;
    const stringFields = ['productName','remarks','deliveryReturnDisposition','businessDate','shiftType'];
    const value = field === 'productId' ? (rawValue || null) : stringFields.includes(field) ? rawValue : Number(rawValue);
    if (!stringFields.includes(field) && field !== 'productId' && rawValue === '') {
      toast({ title: 'A blank source value stays unknown', description: 'Enter a verified value from the cited source cell, or exclude the entire shift.' });
      return;
    }
    if (['beginningQty','producedQty','pullOutQty','deliveryReturnQty','endingQty','quantitySold'].includes(field) && (!Number.isInteger(value) || value < 0)) return;
    if (['unitPrice','totalAmount','kg'].includes(field) && (!Number.isFinite(value) || value < 0)) return;
    const rows = [...preview.rows]; const prior = rows[rowIndex]; rows[rowIndex] = { ...prior, [field]: value };
    if (field === 'productId' && value) {
      const selectedProduct = productOptions.find(product => product.id === value);
      if (selectedProduct) rows[rowIndex] = { ...rows[rowIndex], productName: selectedProduct.name, productMatch: 'existing', matchedProductName: selectedProduct.name };
    }
    rows[rowIndex].amountMatches = Number.isFinite(rows[rowIndex].totalAmount) && Number.isFinite(rows[rowIndex].quantitySold) && Number.isFinite(rows[rowIndex].unitPrice) && Math.abs(rows[rowIndex].totalAmount - rows[rowIndex].quantitySold * rows[rowIndex].unitPrice) <= 0.011;
    setPreview(current => ({ ...current, rows }));
    try { const saved = await api.spreadsheetImport.updateRow(preview.importJob.id, prior.importRowIndex ?? rowIndex, { [field]: value }); setPreview(current => ({ ...current, rows: current.rows.map((item,index) => index === rowIndex ? saved.row : item), distribution:saved.distribution||current.distribution, warnings:saved.warnings||current.warnings, reviewSummary:saved.reviewSummary||current.reviewSummary, investigation:saved.investigation||current.investigation })); setInvestigationTarget(current=>current?.sourceRowId===saved.row.sourceRowId?{...current,row:saved.row}:current); setFindingRevision(value=>value+1); await queryClient.invalidateQueries({ queryKey: ['branch-pending-imports'] }); }
    catch (error) { toast({ title: 'Correction was not saved', description: error.message, variant: 'destructive' }); }
  };

  const applyProductMappings = async (mappings = [], autoMatchUnambiguous = true) => {
    if (effectiveReadOnly || !preview?.importJob?.id) return;
    const jobId = preview.importJob.id;
    setProductMappingBusy(true);
    try {
      const result = await api.spreadsheetImport.mapProducts(jobId, { autoMatchUnambiguous, mappings });
      await completeQueuedJob(jobId);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['spreadsheet-import-product-options', jobId] }),
        queryClient.invalidateQueries({ queryKey: ['branch-pending-imports'] }),
        queryClient.invalidateQueries({ queryKey: ['branch-dashboard'] }),
        queryClient.invalidateQueries({ queryKey: ['global-dashboard'] }),
        queryClient.invalidateQueries({ queryKey: ['global-branch-dashboard'] }),
      ]);
      setBulkMappingSelections({});
      toast({
        title: 'Historical product mappings saved',
        description: `${result.automaticallyMappedRows} safe automatic matches and ${result.manuallyMappedRows} rows from selected recurring names. ${result.draftEligibleRowCount} rows linked to draft reports; ${result.pendingReviewRowCount} remain pending. ${result.draftReportsCreated} new draft reports created. Unresolved findings remain open.`,
      });
    } catch (error) {
      toast({ title: 'Product mapping was not saved', description: error.message, variant: 'destructive' });
    } finally {
      setProductMappingBusy(false);
    }
  };

  const saveRecurringProductMappings = () => {
    const mappings = unmappedProductNames
      .filter(item => bulkMappingSelections[item.normalized_name])
      .map(item => ({ sourceName: item.source_name, productId: bulkMappingSelections[item.normalized_name] }));
    if (mappings.length) applyProductMappings(mappings, true);
  };

  const confirmImport = async (mode = 'strict') => {
    if (effectiveReadOnly) return;
    const review=preview.reviewSummary||{};
    const detectedIssueCount = review.unresolvedFindingCount ?? preview.warnings?.length ?? 0;
    const summary = mode === 'historical_import'
      ? `Approve all safely matched rows as Draft Shift Reports?\n\nTotal source rows: ${review.sourceRowCount ?? preview.rowCount}\nRows ready for draft reports: ${review.draftEligibleRowCount ?? 0}\nDraft reports expected: ${review.expectedDraftReports ?? 0}\nRows that will remain pending: ${review.pendingReviewRowCount ?? preview.rowCount}\nUnresolved findings: ${detectedIssueCount}\nValidation-blocking rows: ${review.blockingRecordCount ?? 0}\nAssigned bakery: ${importBranchName || chosenBranch?.name || 'Unavailable'}\n\nRows without a verified product mapping or with validation issues will stay attached to this import as pending review. No catalog products will be created. Findings remain open. Draft amounts and quantities will not enter approved totals, current inventory, POS, or forecasting.`
      : `Confirm ${review.includedRowCount ?? preview.rowCount} included source rows across ${review.includedShiftCount ?? preview.distribution.shiftReports.count} shifts into ${chosenBranch?.name} as Draft Shift Reports? ${review.excludedRowCount||0} rows across ${review.excludedShiftCount||0} whole shifts are explicitly excluded and remain in this import job. Drafts will not be submitted, approved, posted to inventory, or included in forecasting.`;
    if (!window.confirm(summary)) return;
    setConfirming(true);
    try {
      const result = await api.spreadsheetImport.confirm(preview.importJob.id, { mode, confirmed: true, ...(mode === 'historical_import' ? { historicalImportAccepted: true } : { approveNewCatalogPricing: true, manualFallbackApproved: approveManualFallback }) });
      localStorage.setItem(ACTIVE_SPREADSHEET_JOB_KEY, preview.importJob.id);
      setPreview(current => ({ ...current, importJob: { ...current.importJob, status: result.status, stage: 'completed', progress: 100 }, reviewSummary: result.reviewSummary || current.reviewSummary, imported: result }));
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['branch-pending-imports'] }),
        queryClient.invalidateQueries({ queryKey: ['global-dashboard'] }),
        queryClient.invalidateQueries({ queryKey: ['branch-dashboard'] }),
        queryClient.invalidateQueries({ queryKey: ['global-branch-dashboard'] }),
      ]);
      await completeQueuedJob(preview.importJob.id);
      toast({ title: 'Draft Shift Reports saved', description: `${result.reportsCreated?.length ?? 0} draft reports created; ${result.draftEligibleRowCount ?? 0} rows linked and ${result.pendingReviewRowCount ?? 0} retained for review. ${result.reviewSummary?.unresolvedFindingCount ?? detectedIssueCount} findings remain open.` });
    }
    catch (error) { toast({ title: 'Import needs more review', description: error.message, variant: 'destructive' }); }
    finally { setConfirming(false); }
  };

  const approveSavedDrafts = async () => {
    if (effectiveReadOnly || !confirmedJob || approvingDrafts) return;
    const review = preview.reviewSummary || {};
    const sourceRowCount = review.sourceRowCount ?? preview.rowCount ?? preview.rows.length;
    const draftedRowCount = review.draftEligibleRowCount ?? preview.imported?.draftEligibleRowCount ?? 0;
    const pendingReviewRowCount = review.pendingReviewRowCount ?? preview.imported?.pendingReviewRowCount ?? Math.max(0, sourceRowCount - draftedRowCount);
    const draftReportCount = review.expectedDraftReports ?? preview.imported?.reportsCreated?.length ?? importedRecordsQuery.data?.reports?.length ?? 0;
    const unresolvedFindingCount = review.unresolvedFindingCount ?? 0;
    const blockingRecordCount = review.blockingRecordCount ?? 0;
    const confirmed = window.confirm(`Approve all safely matched rows as Draft Shift Reports?\n\nTotal source rows: ${sourceRowCount}\nRows currently linked to drafts: ${draftedRowCount}\nDraft reports currently linked: ${draftReportCount}\nRows still pending review: ${pendingReviewRowCount}\nUnresolved findings: ${unresolvedFindingCount}\nValidation-blocking rows: ${blockingRecordCount}\nAssigned bakery: ${importBranchName || 'Unavailable'}\n\nEligible rows will be reconciled into unapproved draft reports. Rows without a verified active product mapping or with validation issues will remain pending. No products will be created, submitted reports will not be changed, and findings will remain open. Draft figures stay out of approved totals, current inventory, POS, and forecasting.`);
    if (!confirmed) return;

    const jobId = preview.importJob.id;
    setApprovingDrafts(true);
    setDraftApprovalResult(null);
    try {
      const result = await api.spreadsheetImport.approveDrafts(jobId);
      setDraftApprovalResult(result);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['spreadsheet-import-records', user?.id, jobId] }),
        queryClient.invalidateQueries({ queryKey: ['branch-pending-imports'] }),
        queryClient.invalidateQueries({ queryKey: ['branch-dashboard'] }),
        queryClient.invalidateQueries({ queryKey: ['branch-investigation-summary'] }),
        queryClient.invalidateQueries({ queryKey: ['branch-investigations'] }),
        queryClient.invalidateQueries({ queryKey: ['global-dashboard'] }),
        queryClient.invalidateQueries({ queryKey: ['global-branch-dashboard'] }),
      ]);
      let refreshError = null;
      try { await completeQueuedJob(jobId); } catch (error) { refreshError = error; }
      const description = `${result.draftReportsCreated ?? 0} new draft reports; ${result.draftedRowCount ?? 0} rows linked and ${result.pendingReviewRowCount ?? 0} still pending. ${result.unresolvedFindingCount ?? 0} findings remain open.`;
      toast({ title: 'Draft Shift Report approval saved', description: refreshError ? `${description} Refresh the page to reload the saved review.` : description, ...(refreshError ? { variant: 'default' } : {}) });
    } catch (error) {
      toast({ title: 'Draft Shift Reports were not saved', description: error.message, variant: 'destructive' });
    } finally {
      setApprovingDrafts(false);
    }
  };

  const toggleShiftExclusion = async (shift, currentlyExcluded) => {
    if (effectiveReadOnly || confirmedJob) return;
    const reason = currentlyExcluded ? undefined : window.prompt(`Why exclude the entire ${shift.businessDate} ${shift.shiftType} shift? The source rows will remain available for investigation.`);
    if (!currentlyExcluded && (reason == null || reason.trim().length < 3)) return;
    try {
      const result=await api.spreadsheetImport.excludeShift(preview.importJob.id,{businessDate:shift.businessDate,shiftType:shift.shiftType,excluded:!currentlyExcluded,...(currentlyExcluded?{}:{reason:reason.trim()})});
      const detail=await api.spreadsheetImport.get(preview.importJob.id);
      const page=await api.spreadsheetImport.rows(preview.importJob.id,{offset:preview.rowOffset||0,limit:250,search:rowSearch,sort:rowSort});
      setPreview(current=>({...current,rows:page.rows,reviewSummary:result.reviewSummary||detail.reviewSummary,warnings:detail.warnings,distribution:detail.distribution}));
      await queryClient.invalidateQueries({ queryKey: ['branch-pending-imports'] });
      toast({title:currentlyExcluded?'Shift included in review':'Entire shift excluded',description:currentlyExcluded?'Its original source rows remain unchanged.':'All source rows and the reviewer reason remain in the original import job.'});
    } catch(error) { toast({title:'Could not update shift eligibility',description:error.message,variant:'destructive'}); }
  };

  const loadMoreRows = async () => {
    const total = filteredRowCount ?? preview.rowCount ?? preview.rows.length;
    const nextOffset = (preview.rowOffset || 0) + preview.rows.length;
    if (nextOffset >= total) return;
    try { const page = await api.spreadsheetImport.rows(preview.importJob.id, { offset: nextOffset, limit: 250, search: rowSearch, sort: rowSort }); setFilteredRowCount(page.total); setPreview(current => ({ ...current, rows: [...current.rows, ...page.rows] })); }
    catch (error) { toast({ title: 'Could not load more rows', description: error.message, variant: 'destructive' }); }
  };

  const searchRows = async () => {
    try { const page = await api.spreadsheetImport.rows(preview.importJob.id,{offset:0,limit:250,search:rowSearch,sort:rowSort}); setFilteredRowCount(page.total); setPreview(current=>({...current,rows:page.rows,rowOffset:0})); setVisibleRows(25); }
    catch(error) { toast({title:'Could not search import rows',description:error.message,variant:'destructive'}); }
  };

  const viewAffectedRow = async (finding, sourceRowId) => {
    const jobId = preview.importJob.id;
    setRowNavigation({ status: 'loading', message: `Locating source row ${finding.source?.row || ''} in ${finding.source?.sheet || 'the workbook'}…` });
    setInvestigationTarget(null);
    try {
      const target=await api.spreadsheetImport.findingRows(jobId,finding.id,sourceRowId);
      const identity = {
        jobId,
        sourceRowId,
        sourceSheet: target.source?.sheet || finding.source?.sheet,
        sourceRow: target.source?.row ?? finding.source?.row,
      };
      let page = target.rows ? { rows: target.rows, total: target.total, offset: target.offset ?? 0 } : null;
      let rowIndex = page ? findSourceRowIndex(page.rows, identity) : -1;

      if (rowIndex < 0) {
        const total = Math.max(preview.rowCount || 0, target.total || 0);
        for (let offset = 0; offset < total; offset += SOURCE_ROW_PAGE_SIZE) {
          const candidate = await api.spreadsheetImport.rows(jobId, { offset, limit: SOURCE_ROW_PAGE_SIZE, sort: 'sourceRow' });
          const candidateIndex = findSourceRowIndex(candidate.rows, identity);
          if (candidateIndex >= 0) {
            page = { ...candidate, offset };
            rowIndex = candidateIndex;
            break;
          }
          if (!candidate.rows.length) break;
        }
      }

      if (!page || rowIndex < 0) {
        setInvestigationTarget({ ...identity, finding, row: null, reportId: target.reportId || null });
        setRowNavigation({ status: 'not_found', message: `Could not find source row ${identity.sourceRow ?? ''} in worksheet “${identity.sourceSheet || 'unknown'}” for this import.` });
        return;
      }
      setRowSearch('');
      setRowSort('sourceRow');
      setFilteredRowCount(null);
      setPreview(current=>({...current,rows:page.rows,rowCount:page.total,rowOffset:page.offset}));
      setVisibleRows(Math.max(25, rowIndex + 1));
      setInvestigationTarget({ ...identity, finding, row: page.rows[rowIndex], reportId: target.reportId || null });
      setHighlightedSourceRowKey(getSourceRowIdentityKey(identity));
      setRowNavigation({ status: 'found', message: `Showing ${identity.sourceSheet}, source row ${identity.sourceRow}.` });
    } catch(error) {
      setInvestigationTarget({jobId,sourceRowId,finding,row:null,reportId:null});
      setRowNavigation({ status: 'error', message: error.message || 'The linked source row is unavailable for this import.' });
    }
  };

  useEffect(() => {
    const jobId = preview?.importJob?.id;
    if (!jobId || !initialSourceRowId || investigationTarget?.sourceRowId === initialSourceRowId) return;
    let active = true;
    api.spreadsheetImport.rows(jobId, { sourceRowId: initialSourceRowId })
      .then(page => {
        if (!active || !page.rows?.length) return;
        const row = page.rows[0];
        const finding = {
          id: `pending-source-${initialSourceRowId}`,
          title: row.productName ? `${row.productName} source row needs review` : 'Imported source row needs review',
          productName: row.productName || null,
          explanation: row.importOutcome?.reasons?.join(' ') || 'This source row is retained for correction before it can be linked to a draft report.',
          highlightFields: [],
          source: { sheet: row.sourceSheet, row: row.sourceRow, sourceRowId: row.sourceRowId },
        };
        setRowSearch('');
        setPreview(current => ({ ...current, rows: page.rows, rowCount: page.total, rowOffset: page.offset }));
        setVisibleRows(25);
        setInvestigationTarget({ jobId, sourceRowId: row.sourceRowId, sourceSheet: row.sourceSheet, sourceRow: row.sourceRow, finding, row, reportId: row.importOutcome?.reportId || null });
        setHighlightedSourceRowKey(getSourceRowIdentityKey({ jobId, sourceRowId: row.sourceRowId, sourceSheet: row.sourceSheet, sourceRow: row.sourceRow }));
        setRowNavigation({ status: 'found', message: `Showing ${row.sourceSheet}, source row ${row.sourceRow}.` });
      })
      .catch(error => {
        if (active) setRowNavigation({ status: 'error', message: error.message || 'The linked source row is unavailable for this import.' });
      });
    return () => { active = false; };
  }, [preview?.importJob?.id, initialSourceRowId, investigationTarget?.sourceRowId]);

  useEffect(() => {
    if (!investigationTarget?.sourceRowId) return;
    const row = document.getElementById(sourceRowElementId(investigationTarget));
    if (!row) return;
    row.scrollIntoView({behavior:'smooth',block:'center'});
    const firstField = investigationTarget.finding.highlightFields?.[0];
    const cell = firstField ? row.querySelector(`[data-import-field="${firstField}"]`) : null;
    const input = cell?.matches('input') ? cell : cell?.querySelector('input');
    if (input instanceof HTMLInputElement && !confirmedJob) { input.focus({preventScroll:true}); input.select(); }
  },[investigationTarget,preview?.rows,confirmedJob]);

  useEffect(()=>{
    if (!highlightedSourceRowKey) return undefined;
    const timer = window.setTimeout(() => setHighlightedSourceRowKey(''), 3500);
    return () => window.clearTimeout(timer);
  },[highlightedSourceRowKey]);

  const backToInvestigation = () => {
    const jobId = investigationTarget?.jobId || preview?.importJob?.id;
    setInvestigationTarget(null);
    setRowNavigation(null);
    document.getElementById(`investigation-report-${jobId}`)?.scrollIntoView({behavior:'smooth',block:'start'});
  };
  const openLinkedReport = () => {
    if (!investigationTarget?.reportId) return;
    const reviewParams = new URLSearchParams({ importJobId: investigationTarget.jobId, returnReportId: investigationTarget.reportId });
    navigate(`${getLinkedReportNavigationPath(investigationTarget.reportId)}?importJobId=${encodeURIComponent(investigationTarget.jobId)}`, {
      state: { from: `/shift-reports?${reviewParams}` },
    });
  };

  const retryJob = async jobId => {
    try {
      let detail = await api.spreadsheetImport.retry(jobId); setJobProgress(detail);
      for (let attempt = 0; attempt < 1200; attempt += 1) {
        await new Promise(resolve => setTimeout(resolve, 750)); detail = await api.spreadsheetImport.get(jobId); setJobProgress(detail);
        if (['review_ready','failed','cancelled'].includes(detail.status)) break;
      }
      if (detail.errors?.code === 'IMPORT_SOURCE_EXPIRED') { markSourceExpired(jobId); return; }
      if (detail.status !== 'review_ready') throw new Error(detail.errors?.message || 'Import retry did not complete.');
      const page = await api.spreadsheetImport.rows(jobId, { offset:0, limit:250 }); setFilteredRowCount(null); setRowSearch('');
      const investigationPage=await api.spreadsheetImport.findings(jobId,{offset:0,limit:30});
      setPreview({ importJob:{ id:jobId,status:detail.status,stage:detail.stage,progress:detail.progress,readOnly:detail.readOnly===true,sourceFileName:detail.sourceFileName,branchId:detail.branchId }, source:detail.source, distribution:detail.distribution, ai:detail.ai, investigation:detail.investigation||investigationPage, warnings:detail.warnings, reviewSummary:detail.reviewSummary, rows:page.rows, rowCount:detail.sourceRowCount, sourceExpired:detail.sourceExpired===true, previewOnly:true });
      setJobProgress(null);
    } catch(error) { if(error.code==='IMPORT_SOURCE_EXPIRED') markSourceExpired(jobId); else toast({ title:'Could not retry import analysis',description:error.message,variant:'destructive' }); }
  };

  const saveManualMapping=async event=>{
    event.preventDefault();if(!manualMapping)return;setMappingBusy(true);
    try{await api.spreadsheetImport.manualMapping(manualMapping.jobId,{sheets:manualMapping.sheets});await completeQueuedJob(manualMapping.jobId);}
    catch(error){if(error.code==='IMPORT_SOURCE_EXPIRED')markSourceExpired(manualMapping.jobId);else toast({title:'Manual mapping needs correction',description:error.message,variant:'destructive'});}
    finally{setMappingBusy(false);}
  };

  const approveMapping=async()=>{
    if(!preview)return;
    try{const result=await api.spreadsheetImport.approveMapping(preview.importJob.id);setMappingApproved(true);toast({title:'Layout mapping approved',description:`Version ${result.version} can be reused for matching ${chosenBranch?.name} workbooks until ${new Date(result.expiresAt).toLocaleDateString()}.`});}
    catch(error){if(error.code==='IMPORT_SOURCE_EXPIRED')markSourceExpired(preview.importJob.id);else toast({title:'Layout mapping was not saved',description:error.message,variant:'destructive'});}
  };

  const reanalyzeWithGroq=async()=>{
    if(!preview)return;if(!aiConsent){toast({title:'Enable AI sharing first',description:'Groq receives selected headers, sample rows, and up to three supported embedded images. Check the disclosure before re-analysis.'});return;}setJobProgress({stage:'queued',progress:0});
    try{await api.spreadsheetImport.reanalyze(preview.importJob.id);await completeQueuedJob(preview.importJob.id);}
    catch(error){if(error.code==='IMPORT_SOURCE_EXPIRED')markSourceExpired(preview.importJob.id);else{toast({title:'Groq analysis did not complete',description:error.message,variant:'destructive'});setJobProgress(null);}}
  };

  const cancelJob = async jobId => {
    try { await api.spreadsheetImport.cancel(jobId); setJobProgress({ stage:'cancelled',status:'cancelled',progress:0 }); }
    catch(error) { toast({ title:'Could not cancel import',description:error.message,variant:'destructive' }); }
  };

  useEffect(() => {
    let mounted=true;
    // An explicit saved-job URL owns the review state. The Import Another action
    // also starts with a blank form instead of restoring the previous active job.
    if (restoreJobId || freshUpload) return () => { mounted=false; };
    const jobId=localStorage.getItem(ACTIVE_SPREADSHEET_JOB_KEY);
    if(!jobId) return () => { mounted=false; };
    (async()=>{
      try {
        let detail=await api.spreadsheetImport.get(jobId);
        while(mounted && ['queued','processing'].includes(detail.status)) { setJobProgress(detail); await new Promise(resolve=>setTimeout(resolve,1000)); detail=await api.spreadsheetImport.get(jobId); }
        if(!mounted) return;
        if(detail.errors?.code==='IMPORT_SOURCE_EXPIRED'&&detail.status!=='review_ready'&&detail.status!=='confirmed'){markSourceExpired(jobId);return;}
        if(detail.status==='mapping_required'){await loadMappingRequired(jobId,detail.errors?.message);return;}
        if(['failed','cancelled'].includes(detail.status)) { setJobProgress(detail); return; }
        if(shouldRestoreActiveSpreadsheetJob(detail.status)) {
          navigate(`/shift-reports?importJobId=${encodeURIComponent(jobId)}`, { replace: true });
          return;
        }
      } catch { if(mounted) localStorage.removeItem(ACTIVE_SPREADSHEET_JOB_KEY); }
    })();
    return ()=>{mounted=false;};
  },[]);

  return <Card className="border-primary/20">
    <CardHeader className="pb-3">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <CardTitle className="flex items-center gap-2 text-base"><FileSpreadsheet className="h-4 w-4" />{confirmedJob ? 'Confirmed spreadsheet import' : 'Prepare a Shift Report workbook'}</CardTitle>
          <p className="text-sm text-muted-foreground">{confirmedJob ? 'This confirmed import is open for review from its saved job. Authorized bakery reviewers can correct source rows while preserving original workbook values; saved draft reports remain unapproved.' : 'Preview an XLSX workbook and review its source rows and investigation findings. Preview saves a review job only; no business records are created until you confirm the import.'}</p>
        </div>
        {confirmedJob && canManageImport && !effectiveReadOnly && <Button size="sm" variant="outline" onClick={() => { clearActiveSpreadsheetJob(preview?.importJob?.id); navigate('/shift-reports?importMode=1&newImport=1', { replace: true }); }}>Done Import</Button>}
      </div>
    </CardHeader>
    <CardContent className="space-y-4">
      {canManageImport && !operationalBranchId && <p role="alert" className="rounded border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950">This account has no valid assigned operational bakery. Spreadsheet imports are unavailable until an administrator assigns one.</p>}
      {!confirmedJob && !effectiveReadOnly && <form onSubmit={runPreview} className="grid gap-3 md:grid-cols-[minmax(180px,0.8fr)_minmax(220px,1.2fr)_auto] md:items-end">
        <label className="text-sm font-medium">Bakery
          <select aria-label="Import bakery" className="mt-1 h-10 w-full rounded-md border bg-background px-3" value={branchId} onChange={event => { setBranchId(event.target.value); setPreview(null); }} disabled={busy || branchesQuery.isLoading}>
            {branches.map(branch => <option key={branch.id} value={branch.id}>{branch.name}</option>)}
          </select>
        </label>
        <label className="text-sm font-medium">Excel workbook
          <input aria-label="Shift Report workbook" type="file" accept=".xlsx,.xls,.csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel,text/csv" className="mt-1 block h-10 w-full rounded-md border bg-background px-2 py-1.5 text-sm file:mr-3 file:rounded file:border-0 file:bg-muted file:px-2 file:py-1" onChange={event => { setFile(event.target.files?.[0] || null); setPreview(null); setAiConsent(false); }} disabled={busy} />
        </label>
        <Button type="submit" disabled={!file || !branchId || busy || file.size > 50 * 1024 * 1024} className="min-h-10">{busy ? <><LoaderCircle className="mr-2 h-4 w-4 animate-spin" />Processing</> : <><WandSparkles className="mr-2 h-4 w-4" />Preview workbook</>}</Button>
      </form>}
      {!confirmedJob && !effectiveReadOnly && <label className="flex items-start gap-2 rounded-md border p-3 text-xs"><input className="mt-0.5" type="checkbox" checked={aiConsent} onChange={event=>setAiConsent(event.target.checked)} /><span><b>Allow Groq AI analysis for this upload.</b> If checked, the backend sends worksheet names, selected headers, short sample rows, target bakery name, and up to three supported embedded images to Groq for layout and note analysis. It does not send the entire workbook as a file. AI suggestions stay review-only; deterministic cell values remain authoritative. If unchecked, no workbook content is sent to Groq and an unfamiliar layout requires manual mapping.</span></label>}
      {jobProgress && <div role="status" className="rounded border p-3 text-sm"><p>{({ uploading:'Uploading',queued:'Queued',parsing_excel:'Parsing Excel',groq_analysis:'Groq AI Analysis',validating:'Validating',review_ready:'Review Ready',mapping_required:'Manual column mapping required',source_expired:'Source file expired — please upload again',failed:'Analysis failed',cancelled:'Cancelled' })[jobProgress.stage] || 'Processing'} · {jobProgress.progress || 0}%</p><progress className="mt-2 h-2 w-full" max="100" value={jobProgress.progress || 0} />{jobProgress.id && ['failed','cancelled'].includes(jobProgress.status) && jobProgress.errors?.code!=='IMPORT_SOURCE_EXPIRED' && <div className="mt-2 flex gap-2"><Button size="sm" variant="outline" onClick={() => retryJob(jobProgress.id)}>Retry analysis</Button><Button size="sm" variant="outline" onClick={() => setJobProgress(null)}>Dismiss</Button></div>}{jobProgress.id && ['queued','processing'].includes(jobProgress.status) && <Button className="mt-2" size="sm" variant="outline" onClick={() => cancelJob(jobProgress.id)}>Cancel processing</Button>}{jobProgress.errors?.message && <p className="mt-2 text-destructive">{jobProgress.errors.message}</p>}</div>}
      {!confirmedJob && !effectiveReadOnly && manualMapping && <form onSubmit={saveManualMapping} className="space-y-3 rounded-md border border-amber-300 bg-amber-50/60 p-3">
        <div><h3 className="font-semibold">Map workbook columns manually</h3><p className="text-xs text-muted-foreground">The workbook remains staged. Select each relevant header and skip cover or summary sheets. Numeric values still come directly from the spreadsheet; no Groq result is claimed.</p></div>
        <div className="max-h-[30rem] space-y-3 overflow-auto">
          {manualMapping.structure.map(sheet=>{
            const selected=manualMapping.sheets[sheet.name]||{skip:false,headerRow:sheet.headerCandidates[0]?.row||1,fields:{}};
            const header=sheet.headerCandidates.find(item=>item.row===selected.headerRow)||sheet.headerCandidates[0];
            const setSheet=update=>setManualMapping(current=>({...current,sheets:{...current.sheets,[sheet.name]:{...current.sheets[sheet.name],...update}}}));
            const headers=header?.headers||[];
            return <details key={sheet.name} open={manualMapping.structure.length===1} className="rounded border bg-background p-3">
              <summary className="cursor-pointer text-sm font-medium">{sheet.name} · {sheet.rowCount} rows</summary>
              <label className="mt-2 flex items-center gap-2 text-sm"><input type="checkbox" checked={Boolean(selected.skip)} onChange={event=>setSheet({skip:event.target.checked})}/>Skip this worksheet</label>
              {!selected.skip&&<div className="mt-3 space-y-3">
                <label className="block text-xs font-medium">Header row<select className="mt-1 h-9 w-full rounded border bg-background px-2" value={selected.headerRow} onChange={event=>setSheet({headerRow:Number(event.target.value),fields:{}})}>{sheet.headerCandidates.map(candidate=><option key={candidate.row} value={candidate.row}>Row {candidate.row}: {candidate.headers.map(cell=>cell.value).join(' · ')||'(blank row)'}</option>)}</select></label>
                <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">{mappingFields.map(([field,label])=><label key={field} className="text-xs font-medium">{label}<select className="mt-1 h-9 w-full rounded border bg-background px-2" value={selected.fields?.[field]??''} onChange={event=>{const fields={...(selected.fields||{})};if(event.target.value==='')delete fields[field];else fields[field]=Number(event.target.value);setSheet({fields});}}><option value="">Not mapped</option>{headers.map(cell=><option key={cell.column} value={cell.column}>{cell.value} · column {cell.column+1}</option>)}</select></label>)}</div>
                {!Number.isInteger(selected.fields?.businessDate)&&<label className="block text-xs font-medium">Constant report date for this worksheet<input type="date" className="mt-1 h-9 rounded border bg-background px-2" value={selected.businessDate||''} onChange={event=>setSheet({businessDate:event.target.value||null})}/></label>}
                {!Number.isInteger(selected.fields?.shiftType)&&<label className="block text-xs font-medium">Constant shift for this worksheet<select className="mt-1 h-9 rounded border bg-background px-2" value={selected.shiftType||''} onChange={event=>setSheet({shiftType:event.target.value||null})}><option value="">Choose shift</option><option value="morning">Morning</option><option value="night">Night</option></select></label>}
                <p className="text-xs text-muted-foreground">Sample rows: {sheet.sampleRows.slice(0,3).map(row=>row.filter(value=>value!==null&&value!=='').join(' · ')).join(' / ')}</p>
              </div>}
            </details>;
          })}
        </div>
        <Button type="submit" disabled={mappingBusy}>{mappingBusy?<><LoaderCircle className="mr-2 h-4 w-4 animate-spin"/>Parsing mapped workbook</>:'Apply mapping and continue to review'}</Button>
      </form>}
      {!confirmedJob && !effectiveReadOnly && <div className="rounded-md border bg-muted/30 p-3 text-xs text-muted-foreground">
        When Groq is configured, the AI receives workbook sheet names, column headers, and up to three sample rows per sheet to interpret ambiguous labels. The full workbook stays in this app. AI suggestions are untrusted and require review. No import or database writes occur here.
      </div>}
      {!confirmedJob && file && file.size > 50 * 1024 * 1024 && <p role="alert" className="text-sm text-destructive">Workbook exceeds the 50 MB upload limit.</p>}
      {preview && <section aria-label="Spreadsheet import preview" className="space-y-4 border-t pt-4">
        {preview.sourceExpired && <p role="status" className="rounded border border-amber-300 bg-amber-50 p-3 text-sm">Source file expired — please upload again to retry Groq or mapping. The saved preview remains available for review.</p>}
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div><h3 className="font-semibold">{preview.source.fileName}</h3><p className="text-xs text-muted-foreground">{preview.source.branchName} · {preview.source.sheetCount} sheets · {preview.source.dateRange?.from} to {preview.source.dateRange?.to} · {preview.rowCount ?? preview.source.sourceRowCount} source rows</p></div>
          <span className={`rounded-full px-2.5 py-1 text-xs ${['ai_analyzed','approved_cached_mapping'].includes(preview.ai.status) ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-900'}`}>{preview.ai.status === 'ai_analyzed' ? `AI analyzed · Groq · ${preview.ai.model}` : preview.ai.status === 'approved_cached_mapping' ? `Approved cached mapping · v${preview.ai.mappingVersion}` : preview.ai.status === 'manual_mapping' ? 'Manual column mapping · user selected' : 'Deterministic mapping · no Groq success claimed'}</span>
        </div>
        {!confirmedJob && !effectiveReadOnly && !preview.imported && <HistoricalImportSummary sourceRowCount={preview.reviewSummary?.sourceRowCount ?? preview.rowCount ?? preview.rows.length} draftEligibleRowCount={preview.reviewSummary?.draftEligibleRowCount} expectedDraftReports={preview.reviewSummary?.expectedDraftReports ?? 0} pendingReviewRowCount={preview.reviewSummary?.pendingReviewRowCount ?? preview.rowCount ?? preview.rows.length} unresolvedFindingCount={preview.reviewSummary?.unresolvedFindingCount ?? preview.warnings?.length ?? 0} blockingRecordCount={preview.reviewSummary?.blockingRecordCount ?? blockingRecordCount} branchName={importBranchName || chosenBranch?.name} disabled={historicalImportDisabled} importing={confirming} onImport={() => confirmImport('historical_import')} />}
        {!['ai_analyzed','approved_cached_mapping'].includes(preview.ai.status) && <p role="status" className="rounded-md border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950">{preview.ai.message || 'This import uses a user-selected or deterministic mapping. No live Groq response is claimed.'} Deterministic parsing controls all numeric and financial values.</p>}
        {preview.ai.status === 'approved_cached_mapping' && <p role="status" className="rounded-md border border-emerald-300 bg-emerald-50 p-3 text-sm">Reused branch-approved mapping version {preview.ai.mappingVersion} from {preview.ai.approvedAt ? new Date(preview.ai.approvedAt).toLocaleDateString() : 'an earlier review'}. Groq was not called for this upload.</p>}
        {!confirmedJob && !effectiveReadOnly && preview.ai.status !== 'ai_analyzed' && preview.ai.status !== 'approved_cached_mapping' && <Button size="sm" variant="outline" disabled={Boolean(jobProgress)} onClick={reanalyzeWithGroq}>Re-analyze with Groq</Button>}
        {!confirmedJob && !effectiveReadOnly && preview.ai.status === 'approved_cached_mapping' && <Button size="sm" variant="outline" disabled={Boolean(jobProgress)} onClick={reanalyzeWithGroq}>Re-analyze with Groq</Button>}
        {preview.ai.status === 'ai_analyzed' && <div className="rounded-md border p-3 text-sm"><p><b>Actual provider response:</b> Groq · {preview.ai.model} · {preview.ai.invokedAt} · request {preview.ai.requestId || 'ID unavailable'} · usage {preview.ai.usage?.total_tokens ?? 'not reported'} tokens</p><p className="mt-1">Workbook type: {preview.ai.workbookType.replaceAll('_', ' ')}. AI suggestions do not alter workbook quantities or financial values.</p>{preview.ai.sheets?.map(sheet => <p key={sheet.name} className="mt-1"><b>{sheet.name}:</b> {sheet.fields.map(item => `${item.field} ← column ${item.column + 1} (${Math.round(item.confidence * 100)}%)`).join(' · ')}</p>)}{preview.ai.normalizationSuggestions?.map((suggestion,index)=><p key={index} className="mt-1">Name suggestion: {suggestion.sourceName} → {suggestion.suggestedName} · {Math.round(suggestion.confidence*100)}% (not applied)</p>)}{preview.ai.uncertainties?.map((note, index) => <p key={index} className="mt-1 text-amber-800">Review: {note}</p>)}</div>}
        {!confirmedJob && !effectiveReadOnly && preview.ai.cacheEligible && preview.ai.status !== 'approved_cached_mapping' && <Button size="sm" variant="outline" disabled={mappingApproved} onClick={approveMapping}>{mappingApproved?'Mapping saved for reuse':'Approve this mapping for matching workbooks'}</Button>}

        {['review_ready','confirmed'].includes(preview.importJob.status) && canManageImport && !effectiveReadOnly && <section aria-label="Bulk historical product mapping" className="space-y-3 rounded-md border border-primary/30 bg-primary/5 p-3">
          <div><h3 className="font-semibold">Bulk product mapping</h3><p className="mt-1 text-sm text-muted-foreground">Automatically match only exact catalog identifiers or unambiguous normalized names. You can also map a recurring source name once for every matching row. Source values and unresolved findings stay in this import; only eligible rows are linked to unapproved draft reports.</p></div>
          <div className="flex flex-wrap items-center gap-3"><Button type="button" size="sm" disabled={productMappingBusy || productOptionsQuery.isLoading || !(Number(preview.reviewSummary?.unverifiedProductMappingCount) > 0)} onClick={() => applyProductMappings([], true)}>{productMappingBusy ? <><LoaderCircle className="mr-2 h-4 w-4 animate-spin" />Saving mappings and drafts</> : 'Auto-map unambiguous catalog matches'}</Button><span className="text-xs text-muted-foreground">{preview.reviewSummary?.unverifiedProductMappingCount ?? unmappedProductNames.reduce((sum,item)=>sum+item.row_count,0)} source rows currently need a product mapping.</span></div>
          {unmappedProductNames.length > 0 && <details className="rounded border bg-background p-3"><summary className="cursor-pointer text-sm font-medium">Map recurring product names ({unmappedProductNames.length} names)</summary><div className="mt-3 max-h-80 space-y-2 overflow-auto">{unmappedProductNames.map(item => <label key={item.normalized_name} className="grid gap-2 rounded border p-2 sm:grid-cols-[minmax(10rem,1fr)_minmax(14rem,2fr)] sm:items-center"><span className="text-sm">{item.source_name}<span className="ml-2 text-xs text-muted-foreground">{item.row_count} rows</span></span><select aria-label={`Map all ${item.source_name} source rows`} className="h-9 rounded border bg-background px-2 text-sm" value={bulkMappingSelections[item.normalized_name] || ''} onChange={event=>setBulkMappingSelections(current=>({...current,[item.normalized_name]:event.target.value||undefined}))}><option value="">Choose verified catalog product</option>{productOptions.map(product=><option key={product.id} value={product.id}>{product.name}{product.sku?` · ${product.sku}`:''}{product.branch_id?' · this bakery':' · shared'}</option>)}</select></label>)}</div><Button type="button" className="mt-3" size="sm" variant="outline" disabled={productMappingBusy || selectedBulkMappingCount === 0} onClick={saveRecurringProductMappings}>{productMappingBusy ? 'Saving mappings…' : `Map selected recurring names (${selectedBulkMappingCount})`}</Button></details>}
          {preview.reviewSummary?.pendingReviewRowCount > 0 && <p className="text-xs text-muted-foreground">{preview.reviewSummary.pendingReviewRowCount} rows remain pending review. Missing amounts, unclear mappings, duplicate product lines, or other validation issues are not guessed or finalized.</p>}
        </section>}
        <SpreadsheetInvestigationReport jobId={preview.importJob.id} investigation={preview.investigation} refreshVersion={findingRevision} onViewRow={viewAffectedRow} onFindingUpdated={()=>setFindingRevision(value=>value+1)} initialFindingId={initialFindingId} readOnlyReview={oversightReadOnly} canAcknowledge={['admin','owner','manager'].includes(user?.role) && !oversightReadOnly} sourceFileName={importFileName} branchName={importBranchName} />
        {rowNavigation && <p role={rowNavigation.status === 'error' || rowNavigation.status === 'not_found' ? 'alert' : 'status'} className={`rounded border p-2 text-sm ${rowNavigation.status === 'error' || rowNavigation.status === 'not_found' ? 'border-amber-300 bg-amber-50 text-amber-950' : 'text-muted-foreground'}`}>{rowNavigation.status === 'loading' && <LoaderCircle className="mr-2 inline h-4 w-4 animate-spin" />}{rowNavigation.message}</p>}
        {investigationTarget && <section aria-label="Affected source row details" className="space-y-3 rounded-md border-2 border-amber-400 bg-amber-50 p-3">
          <div className="flex flex-wrap items-start justify-between gap-2"><div><h4 className="font-semibold">Affected row - {investigationTarget.row?.productName || investigationTarget.finding.productName || investigationTarget.finding.title}</h4><p className="text-xs">{investigationTarget.sourceSheet || investigationTarget.row?.sourceSheet || 'Worksheet unavailable'}, source row {investigationTarget.sourceRow ?? investigationTarget.row?.sourceRow ?? 'unavailable'} | {investigationTarget.row?.businessDate || investigationTarget.finding.businessDate || 'Date unavailable'} | {investigationTarget.row?.shiftType || investigationTarget.finding.shiftType || 'Shift unavailable'}</p></div><div className="flex flex-wrap gap-2"><Button type="button" size="sm" variant="outline" onClick={backToInvestigation}>Back to investigation findings</Button>{investigationTarget.reportId && <Button type="button" size="sm" variant="secondary" onClick={openLinkedReport}>Open full report</Button>}</div></div>
          <p className="text-sm">{investigationTarget.finding.explanation}</p>
          {investigationTarget.row ? <div className="grid gap-2 sm:grid-cols-2"><div className="rounded border bg-background p-2"><b className="text-xs">Original values</b><pre className="mt-1 whitespace-pre-wrap text-xs">{JSON.stringify(investigationTarget.row.originalValues || {}, null, 2)}</pre></div><div className="rounded border bg-background p-2"><b className="text-xs">Corrections</b><pre className="mt-1 whitespace-pre-wrap text-xs">{JSON.stringify(investigationTarget.row.corrections || {}, null, 2)}</pre></div></div> : <p className="rounded border border-amber-300 bg-background p-2 text-sm">The linked source row is not available in the loaded import pages.</p>}
          {(investigationTarget.finding.highlightFields || []).length > 0 && <div className="grid gap-2 sm:grid-cols-2">{investigationTarget.finding.highlightFields.map(field => <div key={field} className="rounded border border-amber-300 bg-background p-2 text-xs"><b>{field}</b><p>Original: {String(investigationTarget.row?.originalValues?.[field] ?? investigationTarget.row?.[field] ?? 'Not available')} | Current: {String(investigationTarget.row?.[field] ?? 'Not available')}</p><p>Source cell: {investigationTarget.row?.sourceCells?.[field] || 'No cell reference'}</p><p>Calculated: {String(investigationTarget.finding.calculatedValues?.[field] ?? investigationTarget.finding.calculatedValues?.expectedEndingQty ?? investigationTarget.finding.calculatedValues?.lineSales ?? 'Not available')}</p></div>)}</div>}
          <p className="text-xs">Hypotheses: {(investigationTarget.finding.possibleExplanations || []).join('; ') || 'Evidence is insufficient to identify a cause.'}</p><p className="text-xs">Recommended checks: {(investigationTarget.finding.recommendedActions || []).join('; ')}</p>
          <p className="text-xs font-medium">{confirmedJob ? 'Corrections to draft-linked source rows update the draft report and preserve original workbook values.' : 'Corrections are saved to this review job and recalculate deterministic findings.'}</p>
        </section>}
        {preview.reviewSummary && <section aria-label="Draft import eligibility summary" className="space-y-3 rounded-md border border-primary/30 bg-muted/30 p-3"><div><h4 className="font-semibold">Draft import eligibility</h4><p className="mt-1 text-sm">{preview.reviewSummary.includedRowCount} source rows included across {preview.reviewSummary.includedShiftCount} complete shifts; {preview.reviewSummary.excludedRowCount} rows excluded across {preview.reviewSummary.excludedShiftCount} complete shifts. {confirmedJob ? `${preview.reviewSummary.pendingReviewRowCount ?? 0} rows remain in the pending-review queue.` : `${preview.reviewSummary.blockingRecordCount} included rows still block strict confirmation.`} {preview.reviewSummary.unresolvedFindingCount} investigation findings remain unresolved, including {preview.reviewSummary.acknowledgedFindingCount} acknowledged findings. Acknowledgment does not resolve findings or bypass validation.</p></div><div className="space-y-1">{(preview.reviewSummary.shifts||[]).map(shift=><div key={`${shift.businessDate}:${shift.shiftType}`} className="flex flex-wrap items-center justify-between gap-2 rounded border bg-background px-2 py-1.5 text-xs"><span>{shift.businessDate} · <span className="capitalize">{shift.shiftType}</span> · {shift.rowCount} source rows · {shift.excluded?'Excluded from drafts':'Included in draft eligibility'}{shift.excluded&&shift.exclusion?.reason?` · Reason: ${shift.exclusion.reason}`:''}</span>{!confirmedJob&&canManageImport&&!effectiveReadOnly&&<Button type="button" size="sm" variant="outline" onClick={()=>toggleShiftExclusion(shift,shift.excluded)}>{shift.excluded?'Include shift':'Exclude entire shift'}</Button>}</div>)}</div></section>}
        <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-4">{importSummary.map(item => <div key={item.module} className="rounded-md border p-3"><p className="text-xs text-muted-foreground">{item.module}</p><p className="text-lg font-semibold">{item.count}</p>{item.matchedCount>0&&<p className="text-xs">{item.matchedCount} existing product matches</p>}{item.reason && <p className="mt-1 text-xs text-muted-foreground">{item.reason}</p>}</div>)}</div>
        <div className="space-y-2"><h4 className="font-medium">Shift summaries</h4><div className="overflow-x-auto rounded-md border"><table className="w-full min-w-[850px] text-sm"><thead className="bg-muted/50"><tr><th className="p-2 text-left">Date</th><th className="p-2 text-left">Shift</th><th className="p-2 text-right">Products</th><th className="p-2 text-right">Qty sold</th><th className="p-2 text-right">Calculated sales</th><th className="p-2 text-right">Source sales</th><th className="p-2 text-right">Difference</th><th className="p-2 text-right">Review rows</th></tr></thead><tbody>{preview.distribution.shiftReports.records.map(group => { const excluded=preview.reviewSummary?.shifts?.find(shift=>shift.businessDate===group.businessDate&&shift.shiftType===group.shiftType)?.excluded===true; return <tr key={`${group.businessDate}-${group.shiftType}`} className={`border-t ${excluded?'text-muted-foreground':''}`}><td className="p-2">{group.businessDate}{excluded&&<div className="text-xs font-medium">Excluded from drafts</div>}</td><td className="p-2 capitalize">{group.shiftType}</td><td className="p-2 text-right">{group.rowCount}</td><td className="p-2 text-right">{group.quantitySoldTotal}</td><td className="p-2 text-right">{money(group.calculatedSalesTotal)}</td><td className="p-2 text-right">{group.salesAmountsComplete?money(group.salesTotal):`Partial ${money(group.salesTotal)}`}</td><td className={`p-2 text-right ${group.salesDifference?'text-amber-800 font-medium':''}`}>{money(group.salesDifference)}{!group.salesAmountsComplete?` (partial; ${group.missingSalesAmountCount} blank amounts)`:''}</td><td className="p-2 text-right">{group.reviewCount}</td></tr>;})}</tbody></table></div><p className="text-xs text-muted-foreground">Reports remain drafts after import. Cash totals are not inferred from product sales.</p></div>
        {preview.warnings?.length > 0 && <div id={`spreadsheet-import-warnings-${preview.importJob.id}`} role="alert" className="rounded-md border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950"><p className="font-semibold"><AlertTriangle className="mr-1 inline h-4 w-4" />Review {preview.warnings.length} source data checks</p>{blockingRecordCount > 0 && <details className="mt-2" open><summary className="cursor-pointer font-medium">Blocking included records ({blockingRecordCount} distinct source rows)</summary><ul className="mt-2 max-h-36 list-inside list-disc space-y-1 overflow-auto">{importBlockers.warnings.map((warning, index) => <li key={`${warning.code}-${warning.sheet}-${warning.row}-${index}`}>{warningLabel(warning.code)}{warning.product ? ` — ${warning.product}` : ''}{warning.sheet ? ` (${warning.sheet}, row ${warning.row})` : ''}</li>)}</ul></details>}<p className="mt-2 text-xs">The full source checks include rows from excluded shifts, which remain available for investigation.</p><ul className="mt-2 max-h-36 list-inside list-disc space-y-1 overflow-auto">{preview.warnings.slice(0, 50).map((warning, index) => <li key={`${warning.code}-${index}`}>{warningLabel(warning.code)}{warning.product ? ` · ${warning.product}` : ''}{warning.sheet ? ` (${warning.sheet}, row ${warning.row})` : ''}</li>)}</ul>{preview.warnings.length > 50 && <p className="mt-1 text-xs">Showing first 50 checks.</p>}</div>}
        {preview.distribution.products.records.length > 0 && <div className="rounded-md border p-3"><h4 className="font-medium">Unverified product proposals (not created during historical import)</h4><div className="mt-2 max-h-52 overflow-auto"><table className="w-full text-xs"><thead><tr><th className="p-2 text-left">Product</th><th className="p-2 text-right">Observed source price</th><th className="p-2 text-right">Rows</th><th className="p-2">Review</th></tr></thead><tbody>{preview.distribution.products.records.map(product=><tr key={product.name} className="border-t"><td className="p-2">{product.name}</td><td className="p-2 text-right">{product.sellingPrice == null ? product.observedPrices.join(', ') : money(product.sellingPrice)}</td><td className="p-2 text-right">{product.rows}</td><td className="p-2">{product.requiresPriceReview ? 'Price varies' : 'Unverified'}</td></tr>)}</tbody></table></div></div>}
        {preview.distribution.products.matchedCount>0&&<div className="rounded-md border p-3 text-sm"><h4 className="font-medium">Existing products that will be linked</h4><ul className="mt-2 space-y-1">{preview.distribution.products.matches.map(product=><li key={product.id}>{product.name} - {product.rows} source rows - {product.branchId?'this bakery':'shared catalog'}</li>)}</ul></div>}
        <div className="flex flex-wrap items-end gap-2"><label className="text-xs font-medium">Search source rows<input value={rowSearch} onChange={event=>setRowSearch(event.target.value)} className="mt-1 h-9 rounded border bg-background px-2 text-sm" placeholder="Product or worksheet" /></label><label className="text-xs font-medium">Sort by<select value={rowSort} onChange={event=>setRowSort(event.target.value)} className="mt-1 h-9 rounded border bg-background px-2 text-sm"><option value="sourceRow">Source row</option><option value="businessDate">Date</option><option value="shiftType">Shift</option><option value="productName">Product</option><option value="quantitySold">Quantity sold</option><option value="totalAmount">Sales</option></select></label><Button size="sm" variant="outline" onClick={searchRows}>Apply</Button><span className="text-xs text-muted-foreground">{filteredRowCount ?? preview.rowCount ?? preview.rows.length} matching rows{preview.rowOffset > 0 ? ` (showing ${preview.rowOffset + 1}-${Math.min(preview.rowOffset + preview.rows.length, preview.rowCount || preview.rows.length)})` : ''}</span></div>
        <details id={`spreadsheet-source-rows-${preview.importJob.id}`} open><summary className="cursor-pointer text-sm font-medium">{effectiveReadOnly ? 'Read-only source rows' : 'Editable source rows'} ({preview.rowCount ?? preview.rows.length})</summary><div className="mt-2 max-h-[32rem] overflow-auto rounded-md border"><table className="w-max min-w-full text-xs"><thead className="sticky top-0 z-10 bg-muted"><tr>{['Sheet / row','Date','Shift','Product','Weight (kg)','Opening','Produced','Pull out','Delivery / return','Remaining','Sold','Unit price','Sales','Remarks','Catalog mapping','Match','Validation status','Changes'].map((x,index) => <th key={x} className={`whitespace-nowrap p-2 text-left ${index===0?'sticky left-0 z-30 bg-muted':index===3?'sticky left-32 z-20 bg-muted':''}`}>{x}</th>)}</tr></thead><tbody>{preview.rows.slice(0, visibleRows).map((row,index) => { const identity={jobId:preview.importJob.id,sourceSheet:row.sourceSheet,sourceRow:row.sourceRow,sourceRowId:row.sourceRowId}; const rowKey=getSourceRowIdentityKey(identity); const isAffected=investigationTarget?.jobId===identity.jobId&&sourceRowMatchesIdentity(row,investigationTarget); return <tr id={sourceRowElementId(identity)} data-import-job-id={identity.jobId} data-source-sheet={row.sourceSheet} data-source-row={row.sourceRow} data-source-row-id={row.sourceRowId} key={rowKey} className={`border-t ${highlightedSourceRowKey===rowKey?'bg-amber-200 ring-2 ring-inset ring-amber-500':''}`}><td className="sticky left-0 z-10 w-32 bg-background p-2">{row.sourceSheet} / {row.sourceRow}</td><td className="p-1">{effectiveReadOnly ? row.businessDate : <input type="date" aria-label={`Business date ${row.sourceSheet} row ${row.sourceRow}`} className="w-32 rounded border bg-background px-1 py-1" defaultValue={row.businessDate || ""} onBlur={event=>event.target.value && event.target.value!==row.businessDate && correctRow(index,"businessDate",event.target.value)} />}</td><td className="p-1">{effectiveReadOnly ? row.shiftType : <select aria-label={`Shift ${row.sourceSheet} row ${row.sourceRow}`} className="rounded border bg-background px-1 py-1" defaultValue={row.shiftType || ""} onChange={event=>event.target.value && event.target.value!==row.shiftType && correctRow(index,"shiftType",event.target.value)}><option value="">Missing</option><option value="morning">Morning</option><option value="night">Night</option></select>}</td>{[['productName','text'],['kg','number'],['beginningQty','number'],['producedQty','number'],['pullOutQty','number'],['deliveryReturnQty','number'],['endingQty','number'],['quantitySold','number'],['unitPrice','number'],['totalAmount','number'],['remarks','text']].map(([field,type]) => <td key={field} data-import-field={field} style={isAffected&&investigationTarget.finding.highlightFields?.includes(field)?{backgroundColor:'#fef3c7',outline:'2px solid #f59e0b'}:undefined} className={`${field==='productName'?'sticky left-32 z-10 bg-background':'p-1'}`}><input aria-label={`${field} ${row.sourceSheet} row ${row.sourceRow}`} title={row[field] == null && type === 'number' ? `Missing source value${row.sourceCells?.[field] ? ` at ${row.sourceCells[field]}` : ''}` : row.corrections?.[field] ? `Source: ${row.corrections[field].original}; corrected: ${row.corrections[field].corrected}; reviewed by ${row.corrections[field].reviewerName || 'authorized reviewer'}` : row.sourceCells?.[field] ? `Source cell ${row.sourceCells[field]}` : ''} type={type} min={type === 'number' ? 0 : undefined} step={type === 'number' ? 'any' : undefined} defaultValue={row[field] ?? ''} placeholder={type === 'number' && row[field] == null ? 'Missing' : undefined} readOnly={effectiveReadOnly} onKeyDown={event=>{if(effectiveReadOnly||!['ArrowUp','ArrowDown','ArrowLeft','ArrowRight'].includes(event.key))return;const current=event.currentTarget.closest('td');const rowNode=current?.parentElement;const targetRow=event.key==='ArrowUp'?rowNode?.previousElementSibling:event.key==='ArrowDown'?rowNode?.nextElementSibling:rowNode;const cellIndex=current?.cellIndex+(event.key==='ArrowLeft'?-1:event.key==='ArrowRight'?1:0);const next=targetRow?.children?.[cellIndex]?.querySelector('input');if(next){event.preventDefault();next.focus();next.select?.();}}} onBlur={effectiveReadOnly?undefined:event => { if (type === 'number' && event.target.value === '') { event.target.value = String(row[field] ?? ''); return; } if (String(row[field] ?? '') !== event.target.value) correctRow(index, field, event.target.value); }} className={`rounded border bg-background px-1.5 py-1 focus:outline-none focus:ring-2 focus:ring-primary ${field==='remarks'?'w-48':'w-24'} ${row.corrections?.[field]?'border-amber-500 bg-amber-50':''}`} /></td>)}<td className="p-1">{effectiveReadOnly ? (row.matchedProductName || (row.productMatch === 'new' ? 'Unverified' : row.productMatch)) : <select aria-label={'Catalog product mapping for ' + row.productName + ' row ' + row.sourceRow} className="max-w-52 rounded border bg-background px-1 py-1" value={row.productId || ''} onChange={event => correctRow(index, 'productId', event.target.value)} disabled={productOptionsQuery.isLoading || productOptions.length === 0}><option value="">Unverified mapping</option>{productOptions.map(product => <option key={product.id} value={product.id}>{product.name}{product.branch_id ? ' · this bakery' : ' · shared'}</option>)}</select>}</td><td className="p-2">{row.productMatch}</td><td className="p-2">{row.importOutcome?.disposition === 'draft_linked' ? <span className="font-medium text-emerald-800">Draft-linked</span> : row.importOutcome ? <span className="font-medium text-amber-800" title={(row.importOutcome.reasons || []).join('; ')}>Pending review</span> : row.excluded ? <span className="font-medium text-slate-700">Excluded with reason</span> : row.validationIssues?.length ? <span className="font-medium text-red-800">Missing or invalid source values</span> : row.amountMatches&&row.movementMatches ? 'Ready' : <span className="font-medium text-amber-800">Review</span>}</td><td className="max-w-sm p-2 text-amber-900">{Object.entries(row.corrections||{}).map(([field,change])=>`${field}: ${change.original??'blank'} -> ${change.corrected}${change.reviewerName ? ` (reviewed by ${change.reviewerName})` : ''}`).join('; ')||'-'}</td></tr>;})}</tbody></table></div>{visibleRows < preview.rows.length && <Button className="mt-2" size="sm" variant="outline" onClick={() => setVisibleRows(count => Math.min(count + 50, preview.rows.length))}>Show more rows</Button>}</details>
        {!effectiveReadOnly && preview.rows.slice(0, visibleRows).map((row,index) => row.deliveryReturnQty ? <label key={`${row.sourceSheet}-${row.sourceRowId}-delivery-review`} className="flex flex-wrap items-center gap-2 rounded border border-amber-300 p-2 text-xs"><span>{row.productName} ? {row.sourceSheet}, row {row.sourceRow} ? source delivery/return {row.deliveryReturnQty}</span><select aria-label={`Delivery return interpretation for ${row.productName} row ${row.sourceRow}`} className="rounded border bg-background p-1" value={row.deliveryReturnDisposition || ''} onChange={event => correctRow(index, 'deliveryReturnDisposition', event.target.value)}><option value="">Choose interpretation</option><option value="delivery_out">Delivery out</option><option value="returns_in">Returns in</option><option value="exclude_from_stock_reconciliation">Keep source, exclude from stock reconciliation</option></select></label> : null)}
        {(preview.rowOffset || 0) + preview.rows.length < (preview.rowCount || preview.rows.length) && <Button variant="outline" onClick={loadMoreRows}>Load next page of rows ({(preview.rowOffset || 0) + preview.rows.length} of {preview.rowCount})</Button>}
        {!confirmedJob && !effectiveReadOnly && !preview.imported && <details className="rounded-md border p-3"><summary className="cursor-pointer text-sm font-medium">Strict import options</summary><div className="mt-3 space-y-3">
          {(preview.reviewSummary?.includedNewProductCount ?? preview.distribution.products.count) > 0 && <label className="flex items-start gap-2 rounded border border-amber-300 bg-amber-50 p-3 text-sm"><input type="checkbox" checked={approveNewPrices} onChange={event => setApproveNewPrices(event.target.checked)} /><span>I approve creating {preview.reviewSummary?.includedNewProductCount ?? preview.distribution.products.count} proposed product records from included rows using their first observed historical selling prices as initial catalog prices. Existing product prices will not be changed.</span></label>}
          {!['ai_analyzed','approved_cached_mapping'].includes(preview.ai.status) && <label className="flex items-start gap-2 rounded border border-amber-300 bg-amber-50 p-3 text-sm"><input type="checkbox" checked={approveManualFallback} onChange={event => setApproveManualFallback(event.target.checked)} /><span>Groq did not analyze this upload. I approve continuing with the visible user-selected/deterministic mapping. No live AI verification is claimed.</span></label>}
          <p className="text-sm" aria-live="polite">{confirming ? 'Import confirmation is in progress.' : rowSearch.trim() ? 'Clear the source row search before strict confirmation.' : !['ai_analyzed','approved_cached_mapping'].includes(preview.ai.status) && !approveManualFallback ? 'Approve the visible deterministic/manual mapping before strict confirmation.' : blockingRecordCount > 0 ? <>Strict confirmation is blocked by {blockingRecordCount} source rows. Import the workbook for later review using the action above, or correct the rows before a strict import. <a className="font-medium text-primary underline" href={`#spreadsheet-import-warnings-${preview.importJob.id}`}>View validation checks</a></> : preview.reviewSummary?.mixedExclusionShiftCount > 0 ? 'A shift has only some rows excluded. Include or exclude the whole shift before strict confirmation.' : preview.importJob.status !== 'review_ready' ? `Cannot confirm import while the job is ${preview.importJob.status}.` : 'All included rows have passed blocking validation.'}</p>
          <Button variant="outline" disabled={confirmDisabled} onClick={() => confirmImport('strict')}>{confirming ? 'Importing reviewed records…' : 'Confirm Strict Import as Draft Shift Reports'}</Button>
        </div></details>}
        {confirmedJob && !effectiveReadOnly && <SavedDraftApprovalSummary sourceRowCount={preview.reviewSummary?.sourceRowCount ?? preview.rowCount ?? preview.rows.length} draftEligibleRowCount={preview.reviewSummary?.draftEligibleRowCount ?? preview.imported?.draftEligibleRowCount ?? 0} draftReportCount={preview.reviewSummary?.expectedDraftReports ?? preview.imported?.reportsCreated?.length ?? importedRecordsQuery.data?.reports?.length ?? 0} pendingReviewRowCount={preview.reviewSummary?.pendingReviewRowCount ?? preview.imported?.pendingReviewRowCount ?? 0} unresolvedFindingCount={preview.reviewSummary?.unresolvedFindingCount ?? 0} blockingRecordCount={preview.reviewSummary?.blockingRecordCount ?? 0} branchName={importBranchName || chosenBranch?.name} disabled={effectiveReadOnly} approving={approvingDrafts} onApprove={approveSavedDrafts} result={draftApprovalResult?.jobId === preview.importJob.id ? draftApprovalResult : null} />}
        {confirmedJob && <ImportedRecordsSummary job={{ ...preview.importJob, source_row_count: preview.rowCount, id: preview.importJob.id }} records={importedRecordsQuery.data} importResults={preview.imported} />}
        {confirmedJob && importedRecordsQuery.isError && <p role="alert" className="rounded border border-amber-300 bg-amber-50 p-3 text-sm">This import is confirmed, but its saved records could not be loaded for navigation. Refresh the page or verify the assigned bakery.</p>}
        {!confirmedJob && <p className="text-xs font-medium text-muted-foreground">Preview only. Nothing was imported. Do not treat the report as submitted, POS transactions, purchases, production orders, or approved forecast history.</p>}
      </section>}
    </CardContent>
  </Card>;
}
