/** Return compact staged-import summaries for one already-authorized branch. */
export async function getBranchPendingImports(db, branchId, { limit = 20, offset = 0 } = {}) {
  const safeLimit = Math.max(1, Math.min(50, Math.trunc(Number(limit) || 20)));
  const safeOffset = Math.max(0, Math.min(1000000, Math.trunc(Number(offset) || 0)));
  const [result] = await db.$queryRaw`
    WITH jobs AS (
      SELECT id, status, source_file_name AS "sourceFileName", created_at AS "importedAt",
        CASE WHEN jsonb_typeof(payload->'rows') = 'array' THEN payload->'rows' ELSE '[]'::jsonb END AS "sourceRows",
        CASE WHEN jsonb_typeof(payload->'investigation'->'findings') = 'array' THEN payload->'investigation'->'findings' ELSE '[]'::jsonb END AS findings,
        payload->'reviewSummary' AS "reviewSummary",
        payload->'source'->'dateRange' AS "dateRange"
      FROM spreadsheet_import_jobs
      WHERE branch_id = ${branchId} AND status IN ('review_ready', 'confirmed')
    ), row_stats AS (
      SELECT jobs.id,
        COUNT(source.value)::int AS "sourceRowCount",
        (COUNT(*) FILTER (WHERE source.value ? 'importOutcome'))::int AS "outcomeRowCount",
        (COUNT(*) FILTER (WHERE source.value#>>'{importOutcome,disposition}' = 'pending_review'))::int AS "outcomePendingReviewRowCount",
        (COUNT(*) FILTER (WHERE COALESCE(source.value->>'amountMatches' = 'false', FALSE)
          OR COALESCE(source.value->>'movementMatches' = 'false', FALSE)))::int AS "discrepancyRowCount",
        COALESCE(SUM(CASE
          WHEN COALESCE(source.value->>'totalAmount', '') ~ '^-?[0-9]+([.][0-9]+)?$'
          THEN (source.value->>'totalAmount')::numeric ELSE 0 END), 0)::double precision AS "reportedSales"
      FROM jobs
      LEFT JOIN LATERAL jsonb_array_elements(jobs."sourceRows") AS source(value) ON TRUE
      GROUP BY jobs.id
    ), finding_stats AS (
      SELECT jobs.id,
        (COUNT(*) FILTER (WHERE LOWER(COALESCE(finding.value->>'status', 'Open')) <> 'resolved'
          AND NOT (finding.value->>'active' = 'false' AND COALESCE(finding.value->>'explanation', '') ~* '(no longer reproduce|superseded)')))::int AS "unresolvedFindingCount"
      FROM jobs
      LEFT JOIN LATERAL jsonb_array_elements(jobs.findings) AS finding(value) ON TRUE
      GROUP BY jobs.id
    ), summaries AS (
      SELECT jobs.*, row_stats."sourceRowCount", row_stats."outcomeRowCount", row_stats."outcomePendingReviewRowCount",
        row_stats."discrepancyRowCount", row_stats."reportedSales",
        GREATEST(CASE WHEN row_stats."outcomeRowCount" > 0 THEN row_stats."outcomePendingReviewRowCount"
          ELSE COALESCE(NULLIF(jobs."reviewSummary"->>'pendingReviewRowCount', '')::int, row_stats."outcomePendingReviewRowCount") END, 0) AS "pendingReviewRowCount",
        finding_stats."unresolvedFindingCount"
      FROM jobs
      JOIN row_stats ON row_stats.id = jobs.id
      JOIN finding_stats ON finding_stats.id = jobs.id
    ), pending_jobs AS (
      SELECT * FROM summaries
      WHERE status = 'review_ready' OR "pendingReviewRowCount" > 0 OR "unresolvedFindingCount" > 0
    ), selected_jobs AS (
      SELECT * FROM pending_jobs ORDER BY "importedAt" DESC, id DESC LIMIT ${safeLimit} OFFSET ${safeOffset}
    ), job_details AS (
      SELECT selected_jobs.*,
        shifts.items AS shifts,
        product_lines.items AS "productLines",
        product_lines."productLineCount"
      FROM selected_jobs
      LEFT JOIN LATERAL (
        SELECT COALESCE(jsonb_agg(jsonb_build_object(
          'businessDate', shift_group."businessDate",
          'shiftType', shift_group."shiftType",
          'rowCount', shift_group."rowCount",
          'reportedSales', shift_group."reportedSales"
        ) ORDER BY shift_group."businessDate", shift_group."shiftType"), '[]'::jsonb) AS items
        FROM (
          SELECT COALESCE(source.value->>'businessDate', '') AS "businessDate",
            COALESCE(source.value->>'shiftType', '') AS "shiftType",
            COUNT(*)::int AS "rowCount",
            COALESCE(SUM(CASE
              WHEN COALESCE(source.value->>'totalAmount', '') ~ '^-?[0-9]+([.][0-9]+)?$'
              THEN (source.value->>'totalAmount')::numeric ELSE 0 END), 0)::double precision AS "reportedSales"
          FROM jsonb_array_elements(selected_jobs."sourceRows") AS source(value)
          GROUP BY COALESCE(source.value->>'businessDate', ''), COALESCE(source.value->>'shiftType', '')
        ) AS shift_group
      ) AS shifts ON TRUE
      LEFT JOIN LATERAL (
        SELECT COUNT(*)::int AS "productLineCount",
          COALESCE(jsonb_agg(source_line.item ORDER BY source_line.ordinality)
            FILTER (WHERE source_line.ordinality <= 12), '[]'::jsonb) AS items
        FROM (
          SELECT source.ordinality,
            jsonb_build_object(
              'sourceSheet', source.value->>'sourceSheet',
              'businessDate', source.value->>'businessDate',
              'shiftType', source.value->>'shiftType',
              'productName', source.value->>'productName',
              'endingQty', source.value->'endingQty',
              'quantitySold', source.value->'quantitySold',
              'unitPrice', source.value->'unitPrice',
              'totalAmount', source.value->'totalAmount',
              'pendingReview', source.value#>>'{importOutcome,disposition}' = 'pending_review',
              'discrepancy', COALESCE(source.value->>'amountMatches' = 'false', FALSE)
                OR COALESCE(source.value->>'movementMatches' = 'false', FALSE)
            ) AS item
          FROM jsonb_array_elements(selected_jobs."sourceRows") WITH ORDINALITY AS source(value, ordinality)
        ) AS source_line
      ) AS product_lines ON TRUE
    )
    SELECT (SELECT COUNT(*)::int FROM pending_jobs) AS total,
      (SELECT COALESCE(SUM("pendingReviewRowCount"), 0)::int FROM pending_jobs) AS "pendingReviewRows",
      (SELECT COALESCE(SUM("unresolvedFindingCount"), 0)::int FROM pending_jobs) AS "unresolvedFindings",
      (SELECT COALESCE(SUM("discrepancyRowCount"), 0)::int FROM pending_jobs) AS "discrepancyRows",
      (SELECT COALESCE(SUM("reportedSales"), 0)::double precision FROM pending_jobs) AS "reportedSales",
      COALESCE((SELECT jsonb_agg(jsonb_build_object(
        'id', job_details.id,
        'status', job_details.status,
        'sourceFileName', job_details."sourceFileName",
        'importedAt', job_details."importedAt",
        'dateRange', job_details."dateRange",
        'sourceRowCount', job_details."sourceRowCount",
        'pendingReviewRowCount', job_details."pendingReviewRowCount",
        'unresolvedFindingCount', job_details."unresolvedFindingCount",
        'discrepancyRowCount', job_details."discrepancyRowCount",
        'reportedSales', job_details."reportedSales",
        'shifts', job_details.shifts,
        'productLines', job_details."productLines",
        'productLineCount', job_details."productLineCount"
      ) ORDER BY job_details."importedAt" DESC, job_details.id DESC) FROM job_details), '[]'::jsonb) AS imports
  `;
  return {
    imports: Array.isArray(result?.imports) ? result.imports : [],
    total: Number(result?.total || 0),
    pendingReviewRows: Number(result?.pendingReviewRows || 0),
    unresolvedFindings: Number(result?.unresolvedFindings || 0),
    discrepancyRows: Number(result?.discrepancyRows || 0),
    reportedSales: Number(result?.reportedSales || 0),
    limit: safeLimit,
    offset: safeOffset,
    hasMore: safeOffset + (Array.isArray(result?.imports) ? result.imports.length : 0) < Number(result?.total || 0),
  };
}
