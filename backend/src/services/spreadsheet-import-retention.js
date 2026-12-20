export const SOURCE_EXPIRED_MESSAGE = 'Source file expired — please upload again.';
export const DEFAULT_IMPORT_SOURCE_RETENTION_DAYS = 30;
export const MAX_IMPORT_SOURCE_RETENTION_DAYS = 365;

export function importSourceRetentionDays(value = process.env.IMPORT_SOURCE_RETENTION_DAYS) {
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed < 1) return DEFAULT_IMPORT_SOURCE_RETENTION_DAYS;
  return Math.min(parsed, MAX_IMPORT_SOURCE_RETENTION_DAYS);
}

export function importSourceExpiresAt(createdAt = new Date(), retentionDays = importSourceRetentionDays()) {
  return new Date(new Date(createdAt).getTime() + retentionDays * 24 * 60 * 60 * 1000);
}

export function retainedWorkbookBuffer(job, now = new Date()) {
  if (!job || job.sourcePurgedAt) return null;
  if (job.sourceExpiresAt && new Date(job.sourceExpiresAt).getTime() <= new Date(now).getTime()) return null;
  const source = job.sourceData;
  if (Buffer.isBuffer(source)) return source;
  if (source instanceof Uint8Array) return Buffer.from(source.buffer, source.byteOffset, source.byteLength);
  if (source instanceof ArrayBuffer) return Buffer.from(source);
  if (source?.type === 'Buffer' && Array.isArray(source.data)) return Buffer.from(source.data);
  return null;
}

export function hasRetainedWorkbook(job, now = new Date()) {
  if (!job || job.sourcePurgedAt) return false;
  if (job.sourceExpiresAt && new Date(job.sourceExpiresAt).getTime() <= new Date(now).getTime()) return false;
  if (typeof job.sourceDataAvailable === 'boolean') return job.sourceDataAvailable;
  return retainedWorkbookBuffer(job, now) !== null;
}

async function insertImportJob(tx, { id, branchId, createdById, fileName, sourceHash, sourceData, sourceExpiresAt, aiMetadata }) {
  const inserted = await tx.$queryRaw`INSERT INTO spreadsheet_import_jobs (id,branch_id,created_by_id,source_file_name,source_hash,source_data,source_expires_at,status,stage,progress,source_row_count,ai_metadata,updated_at) VALUES (${id},${branchId},${createdById},${fileName.slice(0,240)},${sourceHash},${sourceData},${sourceExpiresAt},'queued','queued',0,0,${JSON.stringify(aiMetadata)}::jsonb,NOW()) RETURNING id,status,stage,progress`;
  return { job: inserted[0], reused: false };
}

export async function createOrReuseImportJob(db, {
  id, branchId, createdById, fileName, sourceHash, sourceData, sourceExpiresAt, aiMetadata, forceNew = false,
}) {
  return db.$transaction(async tx => {
    const lockKey = `${branchId}:${sourceHash}`;
    await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtextextended(${lockKey}, 0)) IS NULL AS locked`;
    if (forceNew) return insertImportJob(tx, { id, branchId, createdById, fileName, sourceHash, sourceData, sourceExpiresAt, aiMetadata });
    const confirmed = await tx.$queryRaw`SELECT id,status,stage,progress FROM spreadsheet_import_jobs WHERE branch_id=${branchId} AND source_hash=${sourceHash} AND status='confirmed' ORDER BY created_at DESC LIMIT 1`;
    if (confirmed[0]) return { job: confirmed[0], reused: true, alreadyConfirmed: true };
    const existing = await tx.$queryRaw`SELECT id,status,stage,progress FROM spreadsheet_import_jobs WHERE branch_id=${branchId} AND source_hash=${sourceHash} AND source_data IS NOT NULL AND source_expires_at > NOW() AND status IN ('queued','processing','mapping_required','review_ready') ORDER BY created_at DESC LIMIT 1`;
    if (existing[0]?.status === 'mapping_required') {
      const queued = await tx.$queryRaw`UPDATE spreadsheet_import_jobs SET status='queued',stage='queued',progress=0,errors=NULL,updated_at=NOW() WHERE id=${existing[0].id} RETURNING id,status,stage,progress`;
      return { job: queued[0], reused: true, reprocessed: true };
    }
    if (existing[0]) return { job: existing[0], reused: true };
    const expired = await tx.$queryRaw`SELECT id,status,stage,progress FROM spreadsheet_import_jobs WHERE branch_id=${branchId} AND source_hash=${sourceHash} AND (source_data IS NULL OR source_expires_at <= NOW()) AND status IN ('queued','processing','mapping_required','review_ready','failed') ORDER BY created_at DESC LIMIT 1`;
    if (expired[0]) {
      const prior = expired[0];
      const renewed = prior.status === 'review_ready'
        ? await tx.$queryRaw`UPDATE spreadsheet_import_jobs SET source_data=${sourceData},source_expires_at=${sourceExpiresAt},source_purged_at=NULL,updated_at=NOW() WHERE id=${prior.id} RETURNING id,status,stage,progress`
        : prior.status === 'mapping_required'
          ? await tx.$queryRaw`UPDATE spreadsheet_import_jobs SET source_data=${sourceData},source_expires_at=${sourceExpiresAt},source_purged_at=NULL,ai_metadata=${JSON.stringify({status:'manual_mapping_required',allowExternalAnalysis:aiMetadata.allowExternalAnalysis===true})}::jsonb,updated_at=NOW() WHERE id=${prior.id} RETURNING id,status,stage,progress`
          : await tx.$queryRaw`UPDATE spreadsheet_import_jobs SET source_data=${sourceData},source_expires_at=${sourceExpiresAt},source_purged_at=NULL,status='queued',stage='queued',progress=0,errors=NULL,ai_metadata=${JSON.stringify(aiMetadata)}::jsonb,updated_at=NOW() WHERE id=${prior.id} RETURNING id,status,stage,progress`;
      return { job: renewed[0], reused: true, sourceRenewed: true };
    }
    return insertImportJob(tx, { id, branchId, createdById, fileName, sourceHash, sourceData, sourceExpiresAt, aiMetadata });
  }, { timeout: 30_000 });
}

export async function purgeExpiredImportSources(db, now = new Date()) {
  return db.$executeRaw`UPDATE spreadsheet_import_jobs SET source_data=NULL,source_purged_at=NOW(),updated_at=NOW() WHERE source_data IS NOT NULL AND source_expires_at <= ${now} AND status NOT IN ('queued','processing')`;
}
