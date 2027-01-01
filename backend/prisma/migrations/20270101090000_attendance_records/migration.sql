CREATE TABLE "attendance_records" (
  "id" TEXT NOT NULL,
  "staff_id" TEXT NOT NULL,
  "branch_id" TEXT NOT NULL,
  "clock_in_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "clock_out_at" TIMESTAMP(3),
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "attendance_records_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "attendance_records_staff_id_fkey" FOREIGN KEY ("staff_id") REFERENCES "staff_users"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "attendance_records_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE INDEX "attendance_records_branch_id_clock_in_at_idx" ON "attendance_records"("branch_id", "clock_in_at");
CREATE INDEX "attendance_records_staff_id_clock_in_at_idx" ON "attendance_records"("staff_id", "clock_in_at");
CREATE UNIQUE INDEX "attendance_records_one_open_per_staff_key" ON "attendance_records"("staff_id") WHERE "clock_out_at" IS NULL;
