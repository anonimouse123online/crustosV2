import 'dotenv/config';
import { parentPort, workerData } from 'node:worker_threads';
import { PrismaClient } from '@prisma/client';
import { claimQueuedImportJob } from './spreadsheet-import-claims.js';
import { analyzeSpreadsheetImport } from './spreadsheet-import-analysis.js';
import { shiftWorkbookLayoutHash } from './spreadsheet-import.js';
import { buildSpreadsheetInvestigationReport } from './spreadsheet-investigation.js';
import { summarizeSpreadsheetImportReview } from './spreadsheet-import-review.js';
import { retainedWorkbookBuffer, SOURCE_EXPIRED_MESSAGE } from './spreadsheet-import-retention.js';

const prisma = new PrismaClient();
const { jobId } = workerData;
const stage = async (name, progress) => prisma.$executeRaw`UPDATE spreadsheet_import_jobs SET status='processing',stage=${name},progress=${progress},updated_at=NOW() WHERE id=${jobId} AND status<>'cancelled'`;
const heartbeat = setInterval(() => {
  prisma.$executeRaw`UPDATE spreadsheet_import_jobs SET updated_at=NOW() WHERE id=${jobId} AND status='processing'`.catch(() => {});
}, 30_000);
heartbeat.unref();
try {
  const claim = await claimQueuedImportJob(prisma, jobId);
  if (!claim) throw Object.assign(new Error('Import job was already claimed.'), { code: 'IMPORT_NOT_CLAIMED' });
  const [job] = await prisma.$queryRaw`SELECT id, branch_id AS "branchId", created_by_id AS "createdById", source_file_name AS "sourceFileName", source_hash AS "sourceHash", source_data AS "sourceData", source_expires_at AS "sourceExpiresAt", source_purged_at AS "sourcePurgedAt", ai_metadata AS "aiMetadata", status FROM spreadsheet_import_jobs WHERE id=${jobId}`;
  if (!job || job.status !== 'processing') throw Object.assign(new Error('Import job was cancelled or claimed elsewhere.'), { code: 'IMPORT_CANCELLED' });
  await stage('parsing_excel', 10);
  const branch = await prisma.branch.findUnique({ where: { id: job.branchId, status: 'active' }, select: { id: true, name: true } });
  if (!branch) throw Object.assign(new Error('The target bakery is inactive or unavailable.'), { code: 'IMPORT_BRANCH_INACTIVE' });
  const products = await prisma.product.findMany({ where: { status: 'active', OR: [{ branchId: job.branchId }, { branchId: null }] }, select: { id: true, name: true, branchId: true, sellingPrice: true, unit: true } });
  const buffer = retainedWorkbookBuffer(job);
  if (!buffer) throw Object.assign(new Error(SOURCE_EXPIRED_MESSAGE), { code: 'IMPORT_SOURCE_EXPIRED' });
  const layoutHash = shiftWorkbookLayoutHash(buffer,{fileName:job.sourceFileName});
  const requested = job.aiMetadata || {};
  const cached = requested.forceGroq ? null : await prisma.spreadsheetImportMapping.findFirst({ where: { branchId: job.branchId, layoutHash, active: true, OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }] }, orderBy: { version: 'desc' } });
  const cachedMapping = cached ? { layoutHash:cached.layoutHash, templates:cached.templates, version:cached.version, model:cached.model, approvedById:cached.approvedById, approvedAt:cached.approvedAt } : null;
  const { parsed, plan, ai } = await analyzeSpreadsheetImport({ buffer, fileName: job.sourceFileName, branch, products, onStage: stage, manualMapping:requested.manualMapping || null, cachedMapping, forceGroq:Boolean(requested.forceGroq), allowExternalAnalysis:requested.allowExternalAnalysis===true });
  const reviewedPlan = await buildSpreadsheetInvestigationReport({ jobId, branchName: branch.name, plan,
    allowExternalAnalysis: requested.allowExternalAnalysis === true, onStage: stage });
  reviewedPlan.reviewSummary=summarizeSpreadsheetImportReview(reviewedPlan);
  ai.investigation = reviewedPlan.investigation.ai;
  const [current] = await prisma.$queryRaw`SELECT status FROM spreadsheet_import_jobs WHERE id=${jobId}`;
  if (current?.status === 'cancelled') throw Object.assign(new Error('Import job was cancelled.'), { code: 'IMPORT_CANCELLED' });
  await prisma.$executeRaw`UPDATE spreadsheet_import_jobs SET status='review_ready',stage='review_ready',progress=100,source_row_count=${parsed.rows.length},payload=${JSON.stringify({ ...reviewedPlan, rows: reviewedPlan.rows })}::jsonb,distribution=${JSON.stringify(reviewedPlan.distribution)}::jsonb,ai_metadata=${JSON.stringify(ai)}::jsonb,errors=NULL,updated_at=NOW() WHERE id=${jobId} AND status<>'cancelled'`;
} catch (error) {
  if (error.code !== 'IMPORT_NOT_CLAIMED') {
    const safeError = { code: String(error.code || 'IMPORT_PROCESSING_FAILED').slice(0,80), message: String(error.message || 'Spreadsheet analysis failed.').slice(0,500) };
    const needsMapping=error.code==='SPREADSHEET_MAPPING_REQUIRED';
    await prisma.$executeRaw`UPDATE spreadsheet_import_jobs SET status=${needsMapping?'mapping_required':'failed'},stage=${needsMapping?'mapping_required':'failed'},progress=100,errors=${JSON.stringify(safeError)}::jsonb,ai_metadata=${JSON.stringify(needsMapping?{status:'manual_mapping_required',result:'not_analyzed',errorCode:safeError.code}:{status:'failed',result:'failed',errorCode:safeError.code})}::jsonb,updated_at=NOW() WHERE id=${jobId} AND status<>'cancelled'`.catch(() => {});
  }
} finally {
  clearInterval(heartbeat);
  await prisma.$disconnect().catch(() => {});
  parentPort?.postMessage({ jobId, completed: true });
}
