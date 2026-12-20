CREATE TABLE "spreadsheet_import_mappings" (
    "id" TEXT NOT NULL,
    "branch_id" TEXT NOT NULL,
    "layout_hash" CHAR(64) NOT NULL,
    "version" INTEGER NOT NULL,
    "templates" JSONB NOT NULL,
    "model" TEXT,
    "approved_by_id" TEXT NOT NULL,
    "approved_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expires_at" TIMESTAMP(3),
    "active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "spreadsheet_import_mappings_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "spreadsheet_import_mappings_branch_id_layout_hash_version_key"
ON "spreadsheet_import_mappings"("branch_id", "layout_hash", "version");
CREATE INDEX "spreadsheet_import_mappings_branch_id_layout_hash_active_expires_at_idx"
ON "spreadsheet_import_mappings"("branch_id", "layout_hash", "active", "expires_at");
CREATE INDEX "spreadsheet_import_mappings_approved_by_id_approved_at_idx"
ON "spreadsheet_import_mappings"("approved_by_id", "approved_at");

ALTER TABLE "spreadsheet_import_mappings" ADD CONSTRAINT "spreadsheet_import_mappings_branch_id_fkey"
FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "spreadsheet_import_mappings" ADD CONSTRAINT "spreadsheet_import_mappings_approved_by_id_fkey"
FOREIGN KEY ("approved_by_id") REFERENCES "staff_users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "shift_reports" ADD COLUMN "import_job_id" TEXT;
CREATE INDEX "shift_reports_import_job_id_idx" ON "shift_reports"("import_job_id");
ALTER TABLE "shift_reports" ADD CONSTRAINT "shift_reports_import_job_id_fkey"
FOREIGN KEY ("import_job_id") REFERENCES "spreadsheet_import_jobs"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
