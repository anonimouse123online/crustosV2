import { AppError } from '../errors.js';
import { assertOperationalBranchAccess } from '../middleware/auth.js';
import { summarizeSpreadsheetImportReview } from './spreadsheet-import-review.js';

const severityRank = { high: 0, medium: 1, low: 2, info: 3 };
const isSupersededWithReason = finding => finding?.active === false
  && typeof finding.explanation === 'string'
  && /no longer reproduce|superseded/i.test(finding.explanation);

export function buildBranchInvestigationIssues(importJobs = []) {
  const issues = [];
  const jobSummaries = [];
  for (const job of importJobs) {
    let findings = job.findings ?? job.investigation?.findings ?? [];
    if (typeof findings === 'string') {
      try { findings = JSON.parse(findings); } catch { findings = []; }
    }
    if (!Array.isArray(findings)) findings = [];
    let pendingRows = job.pendingRows || [];
    if (typeof pendingRows === 'string') {
      try { pendingRows = JSON.parse(pendingRows); } catch { pendingRows = []; }
    }
    if (!Array.isArray(pendingRows)) pendingRows = [];
    const reviewSummary = job.reviewSummary || summarizeSpreadsheetImportReview({
      rows: job.rows || [], warnings: job.warnings || [], investigation: { findings },
    });
    const sourceFileName=job.sourceFileName||job.source_file_name||'Imported workbook';
    const dateRange=job.businessDateRange||job.business_date_range||null;
    const relatedDraftReports=Array.isArray(job.relatedDraftReports)?job.relatedDraftReports:[];
    const jobId=job.jobId||job.id;
    const sourceRowCount=Number(reviewSummary.sourceRowCount ?? job.sourceRowCount ?? 0);
    const pendingReviewRowCount=Number(reviewSummary.pendingReviewRowCount ?? job.pendingReviewRowCount ?? 0);
    const draftEligibleRowCount=Number(reviewSummary.draftEligibleRowCount ?? job.draftEligibleRowCount ?? 0);
    const importedAt=job.importedAt||job.createdAt||null;
    const unresolvedCount=findings.filter(finding=>finding&&String(finding.status||'Open').toLowerCase()!=='resolved'&&!isSupersededWithReason(finding)).length;
    const totalReviewItems=sourceRowCount+findings.length;
    const completedReviewItems=Math.max(0,sourceRowCount-pendingReviewRowCount)+findings.length-unresolvedCount;
    const reviewProgressPercent=totalReviewItems>0?Math.round(Math.max(0,Math.min(100,completedReviewItems/totalReviewItems*100))):0;
    jobSummaries.push({jobId,status:job.status||'unknown',reviewSummary,sourceRowCount,pendingReviewRowCount,draftEligibleRowCount,reviewProgressPercent,importedAt});
    for (const finding of findings) {
      if (!finding || String(finding.status || 'Open').toLowerCase() === 'resolved' || isSupersededWithReason(finding)) continue;
      const status = finding.status || 'Open';
      issues.push({
        jobId,
        importSourceFileName: sourceFileName,
        jobStatus:job.status||'unknown',
        businessDateRange:dateRange,
        unresolvedFindingCount:reviewSummary.unresolvedFindingCount,
        acknowledgedFindingCount:reviewSummary.acknowledgedFindingCount,
        blockingRecordCount:reviewSummary.blockingRecordCount,
        includedRowCount:reviewSummary.includedRowCount,
        excludedRowCount:reviewSummary.excludedRowCount,
        sourceRowCount,
        draftEligibleRowCount,
        pendingReviewRowCount,
        expectedDraftReports:Number(reviewSummary.expectedDraftReports ?? relatedDraftReports.length),
        unverifiedProposedProductCount:Number(reviewSummary.unverifiedProposedProductCount ?? 0),
        missingQuantityCount:Number(reviewSummary.missingQuantityCount ?? 0),
        missingFinancialValueCount:Number(reviewSummary.missingFinancialValueCount ?? 0),
        duplicateProductCount:Number(reviewSummary.duplicateProductCount ?? 0),
        inventoryMismatchCount:Number(reviewSummary.inventoryMismatchCount ?? 0),
        deliveryReturnDiscrepancyCount:Number(reviewSummary.deliveryReturnDiscrepancyCount ?? 0),
        unverifiedProductMappingCount:Number(reviewSummary.unverifiedProductMappingCount ?? 0),
        reviewProgressPercent,
        importedAt,
        relatedDraftReports,
        findingId: finding.id,
        productName: finding.productName || null,
        title: finding.title || 'Investigation finding',
        businessDate: finding.businessDate || null,
        shiftType: finding.shiftType || null,
        category: finding.category || 'other',
        severity: String(finding.severity || 'info').toLowerCase(),
        reviewStatus: status,
        acknowledged: Boolean(finding.acknowledgment?.acknowledgedAt),
        acknowledgment: finding.acknowledgment || null,
        resolutionStatus: 'Unresolved',
        description: finding.explanation || finding.title || 'Review the linked investigation finding.',
        source: finding.source || null,
      });
    }
    const findingSourceIds = new Set(findings.flatMap(finding => [finding?.sourceRowId, ...(finding?.sourceRowIds || []), finding?.source?.sourceRowId]).filter(Boolean));
    for (const row of pendingRows) {
      if (!row?.sourceRowId || findingSourceIds.has(row.sourceRowId)) continue;
      issues.push({
        jobId,
        importSourceFileName: sourceFileName,
        jobStatus: job.status || 'unknown',
        businessDateRange: dateRange,
        unresolvedFindingCount: reviewSummary.unresolvedFindingCount,
        acknowledgedFindingCount: reviewSummary.acknowledgedFindingCount,
        blockingRecordCount: reviewSummary.blockingRecordCount,
        includedRowCount: reviewSummary.includedRowCount,
        excludedRowCount: reviewSummary.excludedRowCount,
        sourceRowCount,
        draftEligibleRowCount,
        pendingReviewRowCount,
        expectedDraftReports: Number(reviewSummary.expectedDraftReports ?? relatedDraftReports.length),
        unverifiedProposedProductCount: Number(reviewSummary.unverifiedProposedProductCount ?? 0),
        missingQuantityCount: Number(reviewSummary.missingQuantityCount ?? 0),
        missingFinancialValueCount: Number(reviewSummary.missingFinancialValueCount ?? 0),
        duplicateProductCount: Number(reviewSummary.duplicateProductCount ?? 0),
        inventoryMismatchCount: Number(reviewSummary.inventoryMismatchCount ?? 0),
        deliveryReturnDiscrepancyCount: Number(reviewSummary.deliveryReturnDiscrepancyCount ?? 0),
        unverifiedProductMappingCount: Number(reviewSummary.unverifiedProductMappingCount ?? 0),
        reviewProgressPercent,
        importedAt,
        relatedDraftReports,
        findingId: null,
        productName: row.productName || null,
        title: row.productName ? `${row.productName} source row needs review` : 'Imported source row needs review',
        businessDate: row.businessDate || null,
        shiftType: row.shiftType || null,
        category: 'pending_review',
        severity: 'high',
        reviewStatus: 'Pending review',
        acknowledged: false,
        resolutionStatus: 'Unresolved',
        description: Array.isArray(row.reasons) && row.reasons.length ? row.reasons.join(' ') : 'This source row is retained for correction before it can be linked to a draft report.',
        source: { sourceRowId: row.sourceRowId, sheet: row.sourceSheet || null, row: row.sourceRow ?? null },
      });
    }
    if (!unresolvedCount && reviewSummary.blockingRecordCount > 0 && !pendingRows.length) {
      issues.push({
        jobId, importSourceFileName:sourceFileName, jobStatus:job.status||'unknown',
        businessDateRange:dateRange, unresolvedFindingCount:0, acknowledgedFindingCount:0,
        blockingRecordCount:reviewSummary.blockingRecordCount, includedRowCount:reviewSummary.includedRowCount,
        excludedRowCount:reviewSummary.excludedRowCount, relatedDraftReports,
        sourceRowCount,draftEligibleRowCount,pendingReviewRowCount,expectedDraftReports:Number(reviewSummary.expectedDraftReports ?? relatedDraftReports.length),
        unverifiedProposedProductCount:Number(reviewSummary.unverifiedProposedProductCount ?? 0),reviewProgressPercent,importedAt,
        missingQuantityCount:Number(reviewSummary.missingQuantityCount ?? 0),missingFinancialValueCount:Number(reviewSummary.missingFinancialValueCount ?? 0),
        duplicateProductCount:Number(reviewSummary.duplicateProductCount ?? 0),inventoryMismatchCount:Number(reviewSummary.inventoryMismatchCount ?? 0),
        deliveryReturnDiscrepancyCount:Number(reviewSummary.deliveryReturnDiscrepancyCount ?? 0),unverifiedProductMappingCount:Number(reviewSummary.unverifiedProductMappingCount ?? 0),
        findingId:null, title:'Import validation requires review', productName:null, businessDate:null,
        shiftType:null, category:'import_validation', severity:'high', reviewStatus:'Open', acknowledged:false,
        resolutionStatus:'Unresolved', description:`${reviewSummary.blockingRecordCount} included source rows still require review. Open the import and correct each affected row before submitting its draft report.`, source:null,
      });
    }
  }
  issues.sort((a, b) => (severityRank[a.severity] ?? 4) - (severityRank[b.severity] ?? 4)
    || String(b.businessDate || '').localeCompare(String(a.businessDate || ''))
    || String(a.productName || a.title).localeCompare(String(b.productName || b.title)));
  const findingOrAggregateIssues=issues.filter(issue=>!issue.source?.sourceRowId||issue.findingId);
  const summary = {
    totalUnresolved: findingOrAggregateIssues.length,
    highSeverity: findingOrAggregateIssues.filter(issue => issue.severity === 'high').length,
    mediumSeverity: findingOrAggregateIssues.filter(issue => issue.severity === 'medium').length,
    lowSeverity: findingOrAggregateIssues.filter(issue => issue.severity === 'low').length,
    acknowledgedUnresolved: findingOrAggregateIssues.filter(issue => issue.acknowledged).length,
    blockingRecords:jobSummaries.reduce((sum,item)=>sum+item.reviewSummary.blockingRecordCount,0),
    reviewReadyJobs:jobSummaries.filter(item=>item.status==='review_ready').length,
    confirmedJobs:jobSummaries.filter(item=>item.status==='confirmed').length,
  };
  return { issues, summary };
}

export function summarizeUnresolvedFindings(findings = []) {
  const unresolved = findings.filter(finding => finding
    && String(finding.status || 'Open').toLowerCase() !== 'resolved'
    && !isSupersededWithReason(finding));
  return {
    totalUnresolved: unresolved.length,
    highSeverity: unresolved.filter(finding => String(finding.severity).toLowerCase() === 'high').length,
    mediumSeverity: unresolved.filter(finding => String(finding.severity).toLowerCase() === 'medium').length,
    lowSeverity: unresolved.filter(finding => String(finding.severity).toLowerCase() === 'low').length,
    acknowledgedUnresolved: unresolved.filter(finding => Boolean(finding.acknowledgment?.acknowledgedAt)).length,
  };
}

const toCount = value => Number.isFinite(Number(value)) ? Number(value) : 0;

function summarizeBranchInvestigationRows(rows = []) {
  const summary = {
    totalUnresolved: 0,
    highSeverity: 0,
    mediumSeverity: 0,
    lowSeverity: 0,
    acknowledgedUnresolved: 0,
    blockingRecords: 0,
    reviewReadyJobs: 0,
    confirmedJobs: 0,
    unacknowledgedJobIds: [],
  };
  for (const row of rows) {
    const reviewSummary = row.reviewSummary || summarizeSpreadsheetImportReview({
      rows: Array.isArray(row.legacyRows) ? row.legacyRows : [],
      warnings: Array.isArray(row.legacyWarnings) ? row.legacyWarnings : [],
      investigation: { findings: [] },
    });
    const unresolved = toCount(row.unresolvedCount);
    const validationIssue = unresolved === 0 && toCount(reviewSummary.blockingRecordCount) > 0 && toCount(row.pendingSourceRows) === 0;
    summary.totalUnresolved += unresolved + Number(validationIssue);
    summary.highSeverity += toCount(row.highCount) + Number(validationIssue);
    summary.mediumSeverity += toCount(row.mediumCount);
    summary.lowSeverity += toCount(row.lowCount);
    summary.acknowledgedUnresolved += toCount(row.acknowledgedCount);
    summary.blockingRecords += toCount(reviewSummary.blockingRecordCount);
    if (row.status === 'review_ready') summary.reviewReadyJobs += 1;
    if (row.status === 'confirmed') summary.confirmedJobs += 1;
    if (toCount(row.unacknowledgedCount) > 0) summary.unacknowledgedJobIds.push(row.jobId);
  }
  return summary;
}

/**
 * Aggregate investigation counters in PostgreSQL. Findings are stored inside a JSONB import payload,
 * so PostgreSQL must inspect the array to count it, but only summary scalars and legacy rows that
 * lack a persisted review summary cross into Node. No finding details are loaded for the dashboard.
 */
export async function getBranchInvestigationSummary(db, branchId) {
  const rows = await db.$queryRaw`
    WITH jobs AS (
      SELECT id AS "jobId", status, source_row_count AS "sourceRowCount",
        payload->'reviewSummary' AS "reviewSummary",
        CASE WHEN payload->'reviewSummary' IS NULL THEN payload->'rows' ELSE NULL END AS "legacyRows",
        CASE WHEN payload->'reviewSummary' IS NULL THEN payload->'warnings' ELSE NULL END AS "legacyWarnings",
        COALESCE(payload->'investigation'->'findings', '[]'::jsonb) AS findings,
        COALESCE(payload->'rows', '[]'::jsonb) AS sourceRows
      FROM spreadsheet_import_jobs
      WHERE branch_id = ${branchId} AND status IN ('review_ready', 'confirmed')
    )
    SELECT jobs."jobId", jobs.status, jobs."reviewSummary", jobs."legacyRows", jobs."legacyWarnings",
      COALESCE(stats."unresolvedCount", 0)::int AS "unresolvedCount",
      COALESCE(stats."highCount", 0)::int AS "highCount",
      COALESCE(stats."mediumCount", 0)::int AS "mediumCount",
      COALESCE(stats."lowCount", 0)::int AS "lowCount",
      COALESCE(stats."acknowledgedCount", 0)::int AS "acknowledgedCount",
      COALESCE(stats."unacknowledgedCount", 0)::int AS "unacknowledgedCount",
      COALESCE(pending."pendingSourceRows", 0)::int AS "pendingSourceRows"
    FROM jobs
    LEFT JOIN LATERAL (
      SELECT COUNT(*) FILTER (WHERE LOWER(COALESCE(finding.value->>'status', 'Open')) <> 'resolved'
          AND NOT (finding.value->>'active' = 'false' AND COALESCE(finding.value->>'explanation', '') ~* '(no longer reproduce|superseded)')) AS "unresolvedCount",
        COUNT(*) FILTER (WHERE LOWER(COALESCE(finding.value->>'status', 'Open')) <> 'resolved'
          AND NOT (finding.value->>'active' = 'false' AND COALESCE(finding.value->>'explanation', '') ~* '(no longer reproduce|superseded)')
          AND LOWER(COALESCE(finding.value->>'severity', 'info')) = 'high') AS "highCount",
        COUNT(*) FILTER (WHERE LOWER(COALESCE(finding.value->>'status', 'Open')) <> 'resolved'
          AND NOT (finding.value->>'active' = 'false' AND COALESCE(finding.value->>'explanation', '') ~* '(no longer reproduce|superseded)')
          AND LOWER(COALESCE(finding.value->>'severity', 'info')) = 'medium') AS "mediumCount",
        COUNT(*) FILTER (WHERE LOWER(COALESCE(finding.value->>'status', 'Open')) <> 'resolved'
          AND NOT (finding.value->>'active' = 'false' AND COALESCE(finding.value->>'explanation', '') ~* '(no longer reproduce|superseded)')
          AND LOWER(COALESCE(finding.value->>'severity', 'info')) = 'low') AS "lowCount",
        COUNT(*) FILTER (WHERE LOWER(COALESCE(finding.value->>'status', 'Open')) <> 'resolved'
          AND NOT (finding.value->>'active' = 'false' AND COALESCE(finding.value->>'explanation', '') ~* '(no longer reproduce|superseded)')
          AND NULLIF(finding.value#>>'{acknowledgment,acknowledgedAt}', '') IS NOT NULL) AS "acknowledgedCount",
        COUNT(*) FILTER (WHERE LOWER(COALESCE(finding.value->>'status', 'Open')) <> 'resolved'
          AND NOT (finding.value->>'active' = 'false' AND COALESCE(finding.value->>'explanation', '') ~* '(no longer reproduce|superseded)')
          AND NULLIF(finding.value#>>'{acknowledgment,acknowledgedAt}', '') IS NULL) AS "unacknowledgedCount"
      FROM jsonb_array_elements(jobs.findings) AS finding(value)
    ) stats ON TRUE
    LEFT JOIN LATERAL (
      SELECT COUNT(*) AS "pendingSourceRows"
      FROM jsonb_array_elements(jobs.sourceRows) AS source(value)
      WHERE source.value#>>'{importOutcome,disposition}' = 'pending_review'
    ) pending ON TRUE
  `;
  return summarizeBranchInvestigationRows(rows);
}

/** Return one bounded issue page. JSONB arrays are scanned and sorted in PostgreSQL, never materialized as a full Node list. */
export async function getBranchInvestigationPage(db, branchId, { offset = 0, limit = 20, kind = 'all' } = {}) {
  const safeOffset = Math.max(0, Math.min(1000000, Math.trunc(Number(offset) || 0)));
  const safeLimit = Math.max(1, Math.min(20, Math.trunc(Number(limit) || 20)));
  const safeKind = ['all', 'findings', 'pending'].includes(kind) ? kind : 'all';
  const [result] = await db.$queryRaw`
    WITH jobs AS (
      SELECT id AS "jobId", status, source_file_name AS "sourceFileName", created_at AS "importedAt",
        CASE WHEN jsonb_typeof(payload->'investigation'->'findings') = 'array' THEN payload->'investigation'->'findings' ELSE '[]'::jsonb END AS findings,
        CASE WHEN jsonb_typeof(payload->'rows') = 'array' THEN payload->'rows' ELSE '[]'::jsonb END AS sourceRows,
        payload->'source'->'dateRange' AS "businessDateRange"
      FROM spreadsheet_import_jobs
      WHERE branch_id = ${branchId} AND status IN ('review_ready', 'confirmed')
    ), linked_source_ids AS (
      SELECT DISTINCT jobs."jobId", reference."sourceRowId"
      FROM jobs CROSS JOIN LATERAL jsonb_array_elements(jobs.findings) AS finding(value)
      CROSS JOIN LATERAL (VALUES
        (NULLIF(finding.value->>'sourceRowId', '')),
        (NULLIF(finding.value#>>'{source,sourceRowId}', ''))
      ) AS reference("sourceRowId")
      WHERE reference."sourceRowId" IS NOT NULL
      UNION
      SELECT jobs."jobId", source_id.value
      FROM jobs CROSS JOIN LATERAL jsonb_array_elements(jobs.findings) AS finding(value)
      CROSS JOIN LATERAL jsonb_array_elements_text(CASE WHEN jsonb_typeof(finding.value->'sourceRowIds') = 'array'
        THEN finding.value->'sourceRowIds' ELSE '[]'::jsonb END) AS source_id(value)
    ), finding_candidates AS (
      SELECT jobs."jobId", 'finding'::text AS kind, finding.ordinality,
        LOWER(COALESCE(finding.value->>'severity', 'info')) AS severity,
        finding.value->>'businessDate' AS businessDate,
        COALESCE(finding.value->>'productName', finding.value->>'title', '') AS sortName
      FROM jobs CROSS JOIN LATERAL jsonb_array_elements(jobs.findings) WITH ORDINALITY AS finding(value, ordinality)
      WHERE LOWER(COALESCE(finding.value->>'status', 'Open')) <> 'resolved'
        AND NOT (finding.value->>'active' = 'false' AND COALESCE(finding.value->>'explanation', '') ~* '(no longer reproduce|superseded)')
        AND ${safeKind !== 'pending'}
    ), pending_candidates AS (
      SELECT jobs."jobId", 'pending'::text AS kind, source.ordinality,
        'high'::text AS severity, source.value->>'businessDate' AS businessDate,
        COALESCE(source.value->>'productName', '') AS sortName
      FROM jobs CROSS JOIN LATERAL jsonb_array_elements(jobs.sourceRows) WITH ORDINALITY AS source(value, ordinality)
      LEFT JOIN linked_source_ids ON linked_source_ids."jobId" = jobs."jobId"
        AND linked_source_ids."sourceRowId" = source.value->>'sourceRowId'
      WHERE source.value#>>'{importOutcome,disposition}' = 'pending_review'
        AND NULLIF(source.value->>'sourceRowId', '') IS NOT NULL
        AND linked_source_ids."sourceRowId" IS NULL
        AND ${safeKind !== 'findings'}
    ), candidates AS (
      SELECT * FROM finding_candidates UNION ALL SELECT * FROM pending_candidates
    ), counted AS (SELECT COUNT(*)::int AS total FROM candidates), page_candidates AS (
      SELECT * FROM candidates ORDER BY CASE severity WHEN 'high' THEN 0 WHEN 'medium' THEN 1 WHEN 'low' THEN 2 ELSE 3 END,
        businessDate DESC NULLS LAST, sortName ASC, "jobId", kind, ordinality
      LIMIT ${safeLimit} OFFSET ${safeOffset}
    ), page AS (
      SELECT page_candidates.severity, page_candidates.businessDate, page_candidates.sortName,
        page_candidates."jobId", page_candidates.kind, page_candidates.ordinality,
        jsonb_build_object(
          'jobId', jobs."jobId", 'importSourceFileName', jobs."sourceFileName", 'jobStatus', jobs.status,
          'businessDateRange', jobs."businessDateRange", 'importedAt', jobs."importedAt",
          'findingId', finding.value->>'id',
          'productName', CASE WHEN page_candidates.kind = 'finding' THEN LEFT(finding.value->>'productName', 100) ELSE LEFT(source.value->>'productName', 100) END,
          'title', CASE WHEN page_candidates.kind = 'finding' THEN LEFT(COALESCE(finding.value->>'title', 'Investigation finding'), 160)
            ELSE LEFT(CASE WHEN NULLIF(source.value->>'productName', '') IS NULL THEN 'Imported source row needs review' ELSE source.value->>'productName' || ' source row needs review' END, 160) END,
          'businessDate', page_candidates.businessDate,
          'shiftType', CASE WHEN page_candidates.kind = 'finding' THEN finding.value->>'shiftType' ELSE source.value->>'shiftType' END,
          'category', CASE WHEN page_candidates.kind = 'finding' THEN COALESCE(finding.value->>'category', 'other') ELSE 'pending_review' END,
          'severity', page_candidates.severity,
          'reviewStatus', CASE WHEN page_candidates.kind = 'finding' THEN COALESCE(finding.value->>'status', 'Open') ELSE 'Pending review' END,
          'acknowledged', CASE WHEN page_candidates.kind = 'finding' THEN NULLIF(finding.value#>>'{acknowledgment,acknowledgedAt}', '') IS NOT NULL ELSE FALSE END,
          'description', CASE WHEN page_candidates.kind = 'finding'
            THEN LEFT(COALESCE(finding.value->>'explanation', finding.value->>'title', 'Review the linked investigation finding.'), 400)
            ELSE LEFT(COALESCE((SELECT string_agg(reason.value, ' ') FROM jsonb_array_elements_text(COALESCE(source.value#>'{importOutcome,reasons}', '[]'::jsonb)) reason(value)), 'This source row is retained for correction before it can be linked to a draft report.'), 400) END,
          'source', CASE WHEN page_candidates.kind = 'finding'
            THEN CASE WHEN finding.value->'source' IS NULL THEN NULL ELSE jsonb_build_object(
              'sourceRowId', COALESCE(finding.value->>'sourceRowId', finding.value#>>'{source,sourceRowId}'),
              'sheet', finding.value#>>'{source,sheet}', 'row', finding.value#>'{source,row}') END
            ELSE jsonb_build_object('sourceRowId', source.value->>'sourceRowId', 'sheet', source.value->>'sourceSheet', 'row', source.value->'sourceRow') END
        ) AS issue
      FROM page_candidates
      JOIN jobs ON jobs."jobId" = page_candidates."jobId"
      LEFT JOIN LATERAL jsonb_array_elements(jobs.findings) WITH ORDINALITY AS finding(value, ordinality)
        ON page_candidates.kind = 'finding' AND finding.ordinality = page_candidates.ordinality
      LEFT JOIN LATERAL jsonb_array_elements(jobs.sourceRows) WITH ORDINALITY AS source(value, ordinality)
        ON page_candidates.kind = 'pending' AND source.ordinality = page_candidates.ordinality
    )
    SELECT counted.total, COALESCE((SELECT jsonb_agg(page.issue ORDER BY
      CASE page.severity WHEN 'high' THEN 0 WHEN 'medium' THEN 1 WHEN 'low' THEN 2 ELSE 3 END,
      page.businessDate DESC NULLS LAST, page.sortName, page."jobId", page.kind, page.ordinality)
      FROM page), '[]'::jsonb) AS issues
    FROM counted
  `;
  const issues = Array.isArray(result?.issues) ? result.issues : [];
  return {
    issues,
    total: toCount(result?.total),
    offset: safeOffset,
    limit: safeLimit,
    hasMore: safeOffset + issues.length < toCount(result?.total),
  };
}

export function assertInvestigationJobReadAccess(user, job) {
  const allowed = (user?.authorizedBranchIds || []).includes(job?.branchId);
  const operational = user?.operationalBranchId === job?.branchId;
  if (!allowed || (user?.role !== 'admin' && !operational)) {
    throw new AppError(403, 'Import job belongs to another bakery.', 'BRANCH_FORBIDDEN');
  }
  return { readOnly: user?.role === 'admin' && !operational };
}

export function assertInvestigationJobWriteAccess(user, job) {
  const roleCanReview = ['admin', 'owner', 'manager'].includes(user?.role);
  if (!roleCanReview) throw new AppError(403, 'This account cannot review import investigations.', 'FORBIDDEN');
  assertOperationalBranchAccess(user, job?.branchId);
}
