import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createOrReuseImportJob,
  hasRetainedWorkbook,
  importSourceExpiresAt,
  importSourceRetentionDays,
  purgeExpiredImportSources,
  retainedWorkbookBuffer,
  SOURCE_EXPIRED_MESSAGE,
} from './spreadsheet-import-retention.js';
import { claimQueuedImportJob, inProcessSpreadsheetWorkerEnabled, recoverSpreadsheetImports } from './spreadsheet-import-queue.js';

test('retained PostgreSQL byte arrays remain readable and expire on the configured deadline', () => {
  const bytes = Buffer.from([0x50, 0x4b, 0x03, 0x04, 1, 2, 3]);
  const dbBytea = new Uint8Array(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const expiry = new Date('2026-12-01T00:00:00.000Z');
  assert.deepEqual(retainedWorkbookBuffer({ sourceData: dbBytea, sourceExpiresAt: expiry }, new Date('2026-11-30T23:59:59Z')), bytes);
  assert.equal(hasRetainedWorkbook({ sourceData: dbBytea, sourceExpiresAt: expiry }, expiry), false);
  assert.equal(retainedWorkbookBuffer({ sourceData: bytes, sourcePurgedAt: new Date() }), null);
  assert.equal(SOURCE_EXPIRED_MESSAGE, 'Source file expired — please upload again.');
});

test('source retention is configurable, bounded, and defaults to thirty days', () => {
  assert.equal(importSourceRetentionDays(undefined), 30);
  assert.equal(importSourceRetentionDays('45'), 45);
  assert.equal(importSourceRetentionDays('999'), 365);
  assert.equal(importSourceRetentionDays('0'), 30);
  assert.equal(importSourceExpiresAt(new Date('2026-11-01T00:00:00.000Z'), 30).toISOString(), '2026-12-01T00:00:00.000Z');
});

test('repeated uploads reuse live jobs and a fresh upload renews expired matching jobs without losing reviews', async () => {
  const jobs = [];
  const db = {
    $transaction: async work => work(db),
    $queryRaw: async (strings, ...values) => {
      const sql = strings.join(' ');
      if (sql.includes('pg_advisory_xact_lock')) return [];
      if (sql.includes('SELECT id,status,stage,progress FROM spreadsheet_import_jobs')) {
        const [branchId, sourceHash] = values;
        const confirmedLookup = sql.includes("status='confirmed'");
        const expiredLookup = sql.includes('source_data IS NULL OR');
        const existing = jobs.filter(job => job.branchId === branchId && job.sourceHash === sourceHash && (confirmedLookup
          ? job.status === 'confirmed'
          : expiredLookup
            ? (!job.sourceData || job.sourceExpiresAt <= new Date()) && ['queued','processing','mapping_required','review_ready','failed'].includes(job.status)
            : job.sourceData && job.sourceExpiresAt > new Date() && ['queued','processing','mapping_required','review_ready'].includes(job.status))).sort((a,b) => b.createdAt - a.createdAt)[0];
        return existing ? [{ id: existing.id, status: existing.status, stage: existing.stage, progress: existing.progress }] : [];
      }
      if (sql.includes('UPDATE spreadsheet_import_jobs SET source_data=')) {
        const expired = jobs.find(job => job.id === values.at(-1));
        expired.sourceData = values[0]; expired.sourceExpiresAt = values[1]; expired.sourcePurgedAt = null;
        if (sql.includes('ai_metadata=')) expired.aiMetadata = JSON.parse(values[2]);
        if (sql.includes("status='queued'")) { expired.status = 'queued'; expired.stage = 'queued'; expired.progress = 0; }
        return [{ id: expired.id, status: expired.status, stage: expired.stage, progress: expired.progress }];
      }
      if (sql.includes("UPDATE spreadsheet_import_jobs SET status='queued'")) {
        const job = jobs.find(item => item.id === values[0]);
        job.status = 'queued'; job.stage = 'queued'; job.progress = 0;
        return [{ id: job.id, status: job.status, stage: job.stage, progress: job.progress }];
      }
      if (sql.includes('INSERT INTO spreadsheet_import_jobs')) {
        const [id, branchId, createdById, fileName, sourceHash, sourceData, sourceExpiresAt] = values;
        const job = { id, branchId, createdById, fileName, sourceHash, sourceData, sourceExpiresAt, status: 'queued', stage: 'queued', progress: 0, createdAt: new Date() };
        jobs.push(job);
        return [{ id, status: job.status, stage: job.stage, progress: job.progress }];
      }
      throw new Error(`Unexpected SQL: ${sql}`);
    },
  };
  const input = { id: 'job-one', branchId: 'biasong', createdById: 'admin', fileName: 'AUGUST-2026.xlsx', sourceHash: 'hash-a', sourceData: Buffer.from('workbook'), sourceExpiresAt: importSourceExpiresAt(), aiMetadata: { status: 'pending', allowExternalAnalysis: false } };
  const first = await createOrReuseImportJob(db, input);
  const repeated = await createOrReuseImportJob(db, { ...input, id: 'job-two' });
  assert.equal(first.reused, false);
  assert.equal(repeated.reused, true);
  assert.equal(repeated.job.id, 'job-one');
  assert.equal(jobs.length, 1);

  jobs[0].status = 'mapping_required';
  const reprocessed = await createOrReuseImportJob(db, { ...input, id: 'job-reprocess' });
  assert.equal(reprocessed.job.id, 'job-one');
  assert.equal(reprocessed.job.status, 'queued');
  assert.equal(reprocessed.reprocessed, true, 'a repeated upload can rerun a mapping-required source job after parser fixes');

  jobs[0].status = 'mapping_required';
  jobs[0].sourceData = null;
  jobs[0].sourceExpiresAt = new Date(Date.now() - 1000);
  jobs.push({ id: 'unrelated-valid', branchId: 'biasong', sourceHash: 'other-hash', sourceData: Buffer.from('keep'), sourceExpiresAt: importSourceExpiresAt(), status: 'review_ready', createdAt: new Date() });
  const fresh = await createOrReuseImportJob(db, { ...input, id: 'job-fresh' });
  assert.equal(fresh.reused, true);
  assert.equal(fresh.sourceRenewed, true);
  assert.equal(fresh.job.id, 'job-one', 'a fresh upload renews the same source-matching review job');
  assert.ok(jobs[0].sourceData);
  assert.equal(jobs.length, 2);
  assert.ok(jobs.find(job => job.id === 'unrelated-valid')?.sourceData);

  const reviewed = jobs.find(job => job.id === 'job-one');
  reviewed.status = 'review_ready';
  reviewed.payload = { reviewedCorrection: true };
  reviewed.sourceData = null;
  reviewed.sourceExpiresAt = new Date(Date.now() - 1000);
  const renewedReview = await createOrReuseImportJob(db, { ...input, id: 'job-review-renewal' });
  assert.equal(renewedReview.job.id, 'job-one');
  assert.deepEqual(reviewed.payload, { reviewedCorrection: true }, 'source renewal preserves reviewed rows and corrections');

  const confirmedRecord = jobs.find(job => job.id === 'job-one');
  confirmedRecord.status = 'confirmed';
  confirmedRecord.sourceData = null;
  confirmedRecord.sourceExpiresAt = new Date(Date.now() - 1000);
  const duplicateConfirm = await createOrReuseImportJob(db, { ...input, id: 'duplicate-confirm' });
  assert.equal(duplicateConfirm.alreadyConfirmed, true);
  assert.equal(duplicateConfirm.job.id, 'job-one');
  assert.equal(jobs.length, 2, 'an expired confirmed source cannot create a duplicate business import');
});

test('expired source cleanup purges only terminal-job bytes and preserves job rows', async () => {
  let statement = '';
  const db = { $executeRaw: async strings => { statement = strings.join(' '); return 1; } };
  assert.equal(await purgeExpiredImportSources(db, new Date('2026-12-01T00:00:00Z')), 1);
  assert.match(statement, /source_data=NULL/);
  assert.match(statement, /source_expires_at <=/);
  assert.match(statement, /status NOT IN \('queued','processing'\)/);
  assert.doesNotMatch(statement, /DELETE FROM/);
});

test('backend recovery expires missing sources and only requeues stale processing jobs', async () => {
  const sql = [];
  const enqueued = [];
  const db = {
    $executeRaw: async strings => { sql.push(strings.join(' ')); return 0; },
    $queryRaw: async strings => { sql.push(strings.join(' ')); return [{ id: 'queued-live' }]; },
  };
  await recoverSpreadsheetImports({ db, enqueue: id => enqueued.push(id) });
  assert.deepEqual(enqueued, ['queued-live']);
  assert.ok(sql.some(statement => statement.includes("status='failed'") && statement.includes('source_expires_at <= NOW()')));
  assert.ok(sql.some(statement => statement.includes("status='queued'") && statement.includes("status='processing'") && statement.includes('source_data IS NOT NULL') && statement.includes("INTERVAL '5 minutes'")));
  assert.ok(sql.some(statement => statement.includes("WHERE status='queued'") && statement.includes('source_expires_at > NOW()')));
  assert.ok(sql.some(statement => statement.includes('source_data=NULL')));
});

test('PostgreSQL queued-job claims are atomic across worker instances', async () => {
  const job = { id: 'queued-one', status: 'queued' };
  const db = {
    $queryRaw: async (strings, id) => {
      const sql = strings.join(' ');
      assert.match(sql, /WHERE id=.*status='queued'/);
      assert.match(sql, /RETURNING id/);
      if (job.id !== id || job.status !== 'queued') return [];
      job.status = 'processing';
      return [{ id }];
    },
  };
  assert.deepEqual(await claimQueuedImportJob(db, 'queued-one'), { id: 'queued-one' });
  assert.equal(await claimQueuedImportJob(db, 'queued-one'), null);
  assert.equal(job.status, 'processing');
});

test('in-process import workers stay local in production and can be enabled by the worker service', () => {
  assert.equal(inProcessSpreadsheetWorkerEnabled({ NODE_ENV: 'development' }), true);
  assert.equal(inProcessSpreadsheetWorkerEnabled({ NODE_ENV: 'production' }), false);
  assert.equal(inProcessSpreadsheetWorkerEnabled({ NODE_ENV: 'production', IMPORT_WORKER_MODE: 'true' }), true);
});
