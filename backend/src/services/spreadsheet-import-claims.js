export async function claimQueuedImportJob(db, jobId) {
  const claimed = await db.$queryRaw`
    UPDATE spreadsheet_import_jobs
    SET status='processing',stage='starting',progress=1,updated_at=NOW()
    WHERE id=${jobId} AND status='queued' AND source_data IS NOT NULL AND source_expires_at > NOW()
    RETURNING id
  `;
  return claimed[0] || null;
}
