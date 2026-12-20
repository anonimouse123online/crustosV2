import { Worker } from 'node:worker_threads';
import { prisma } from '../db.js';
import { purgeExpiredImportSources, SOURCE_EXPIRED_MESSAGE } from './spreadsheet-import-retention.js';

const queue = [];
const active = new Set();
const concurrency = Math.max(1, Math.min(2, Number(process.env.IMPORT_JOB_CONCURRENCY || 1)));
function pump() {
  while (active.size < concurrency && queue.length) {
    const jobId = queue.shift();
    active.add(jobId);
    const worker = new Worker(new URL('./spreadsheet-import-worker.js', import.meta.url), { workerData: { jobId } });
    worker.on('error', error => console.error('Spreadsheet import worker failed:', error.message));
    worker.on('exit', () => { active.delete(jobId); pump(); });
  }
}
export function enqueueSpreadsheetImport(jobId) { if (!queue.includes(jobId) && !active.has(jobId)) queue.push(jobId); pump(); }
export async function recoverSpreadsheetImports({ db = prisma, enqueue = enqueueSpreadsheetImport } = {}) {
  await db.$executeRaw`UPDATE spreadsheet_import_jobs SET status='failed',stage='failed',progress=100,errors=${JSON.stringify({code:'IMPORT_SOURCE_EXPIRED',message:SOURCE_EXPIRED_MESSAGE})}::jsonb,updated_at=NOW() WHERE status IN ('queued','processing') AND (source_data IS NULL OR source_expires_at <= NOW())`;
  await db.$executeRaw`UPDATE spreadsheet_import_jobs SET status='queued',stage='queued',progress=0,updated_at=NOW() WHERE status='processing' AND source_data IS NOT NULL AND source_expires_at > NOW()`;
  const jobs = await db.$queryRaw`SELECT id FROM spreadsheet_import_jobs WHERE status='queued' AND source_data IS NOT NULL AND source_expires_at > NOW() ORDER BY created_at LIMIT 100`;
  for (const job of jobs) enqueue(job.id);
  await purgeExpiredImportSources(db);
}
