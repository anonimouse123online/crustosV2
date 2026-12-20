ALTER TABLE "spreadsheet_import_jobs" ALTER COLUMN "source_data" DROP NOT NULL;
ALTER TABLE "spreadsheet_import_jobs" ADD COLUMN "source_expires_at" TIMESTAMP(3);
ALTER TABLE "spreadsheet_import_jobs" ADD COLUMN "source_purged_at" TIMESTAMP(3);

UPDATE "spreadsheet_import_jobs"
SET "source_expires_at" = "created_at" + INTERVAL '30 days'
WHERE "source_expires_at" IS NULL;

ALTER TABLE "spreadsheet_import_jobs" ALTER COLUMN "source_expires_at" SET NOT NULL;
DROP INDEX "spreadsheet_import_jobs_branch_id_source_hash_key";
CREATE INDEX "spreadsheet_import_jobs_branch_id_source_hash_created_at_idx"
  ON "spreadsheet_import_jobs"("branch_id", "source_hash", "created_at");
CREATE INDEX "spreadsheet_import_jobs_source_expires_at_status_idx"
  ON "spreadsheet_import_jobs"("source_expires_at", "status");
