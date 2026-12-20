CREATE TABLE "spreadsheet_import_jobs" (
    "id" TEXT NOT NULL,
    "branch_id" TEXT NOT NULL,
    "created_by_id" TEXT NOT NULL,
    "source_file_name" VARCHAR(240) NOT NULL,
    "source_hash" CHAR(64) NOT NULL,
    "source_data" BYTEA NOT NULL,
    "status" VARCHAR(32) NOT NULL DEFAULT 'queued',
    "stage" VARCHAR(32) NOT NULL DEFAULT 'uploading',
    "progress" INTEGER NOT NULL DEFAULT 0,
    "source_row_count" INTEGER NOT NULL DEFAULT 0,
    "payload" JSONB,
    "distribution" JSONB,
    "ai_metadata" JSONB,
    "errors" JSONB,
    "confirmed_at" TIMESTAMP(3),
    "cancelled_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "spreadsheet_import_jobs_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "spreadsheet_import_jobs_branch_id_source_hash_key" ON "spreadsheet_import_jobs"("branch_id", "source_hash");
CREATE INDEX "spreadsheet_import_jobs_branch_id_status_created_at_idx" ON "spreadsheet_import_jobs"("branch_id", "status", "created_at");
CREATE INDEX "spreadsheet_import_jobs_created_by_id_created_at_idx" ON "spreadsheet_import_jobs"("created_by_id", "created_at");

ALTER TABLE "spreadsheet_import_jobs" ADD CONSTRAINT "spreadsheet_import_jobs_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "spreadsheet_import_jobs" ADD CONSTRAINT "spreadsheet_import_jobs_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "staff_users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
