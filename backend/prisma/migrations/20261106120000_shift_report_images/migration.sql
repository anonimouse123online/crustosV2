CREATE TABLE "shift_report_images" (
    "id" TEXT NOT NULL,
    "report_id" TEXT NOT NULL,
    "uploaded_by_id" TEXT NOT NULL,
    "file_name" VARCHAR(180) NOT NULL,
    "mime_type" VARCHAR(40) NOT NULL,
    "data" BYTEA NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "shift_report_images_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "shift_report_images_report_id_key" ON "shift_report_images"("report_id");

ALTER TABLE "shift_report_images"
  ADD CONSTRAINT "shift_report_images_report_id_fkey"
  FOREIGN KEY ("report_id") REFERENCES "shift_reports"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "shift_report_images"
  ADD CONSTRAINT "shift_report_images_uploaded_by_id_fkey"
  FOREIGN KEY ("uploaded_by_id") REFERENCES "staff_users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
