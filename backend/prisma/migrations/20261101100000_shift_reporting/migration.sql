CREATE TYPE "ShiftType" AS ENUM ('morning', 'night');
CREATE TYPE "ShiftReportStatus" AS ENUM ('draft', 'submitted', 'under_review', 'correction_requested', 'rejected', 'approved');
CREATE TYPE "ShiftExpensePaymentMethod" AS ENUM ('cash', 'gcash', 'maya', 'card', 'bank_transfer', 'other');
CREATE TYPE "ShiftExpensePaymentSource" AS ENUM ('shift_cash_drawer', 'branch_bank_account', 'gcash_wallet', 'personal_funds', 'other');
CREATE TYPE "ShiftExpenseCategory" AS ENUM ('transportation', 'utilities', 'supplies', 'emergency_purchases', 'repairs_maintenance', 'miscellaneous');
CREATE TYPE "ShiftCashMovementType" AS ENUM ('other_inflow', 'withdrawal_before_count', 'deposit_before_count', 'transfer_in', 'transfer_out');
CREATE TYPE "ShiftSalesAdjustmentDirection" AS ENUM ('addition', 'deduction');

ALTER TABLE "branches"
  ADD COLUMN "shift_reporting_start_date" DATE,
  ADD COLUMN "morning_shift_enabled" BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN "night_shift_enabled" BOOLEAN NOT NULL DEFAULT true;

CREATE TABLE "shift_reports" (
  "id" TEXT NOT NULL,
  "branch_id" TEXT NOT NULL,
  "business_date" DATE NOT NULL,
  "shift_type" "ShiftType" NOT NULL,
  "status" "ShiftReportStatus" NOT NULL DEFAULT 'draft',
  "idempotency_key" TEXT NOT NULL,
  "request_hash" TEXT NOT NULL,
  "reporter_id" TEXT NOT NULL,
  "reviewer_id" TEXT,
  "shift_started_at" TIMESTAMP(3),
  "shift_ended_at" TIMESTAMP(3),
  "cash_sales" DECIMAL(14,2) NOT NULL DEFAULT 0,
  "gcash_sales" DECIMAL(14,2) NOT NULL DEFAULT 0,
  "maya_sales" DECIMAL(14,2) NOT NULL DEFAULT 0,
  "card_sales" DECIMAL(14,2) NOT NULL DEFAULT 0,
  "bank_transfer_sales" DECIMAL(14,2) NOT NULL DEFAULT 0,
  "other_non_cash_sales" DECIMAL(14,2) NOT NULL DEFAULT 0,
  "refunds" DECIMAL(14,2) NOT NULL DEFAULT 0,
  "discounts" DECIMAL(14,2) NOT NULL DEFAULT 0,
  "cash_refunds_paid" DECIMAL(14,2) NOT NULL DEFAULT 0,
  "reported_sales_total" DECIMAL(14,2) NOT NULL DEFAULT 0,
  "opening_cash" DECIMAL(14,2) NOT NULL DEFAULT 0,
  "counted_closing_cash" DECIMAL(14,2),
  "expected_closing_cash" DECIMAL(14,2),
  "cash_variance" DECIMAL(14,2),
  "cashier_explanation" TEXT,
  "notes" TEXT,
  "revision" INTEGER NOT NULL DEFAULT 0,
  "version" INTEGER NOT NULL DEFAULT 1,
  "submitted_at" TIMESTAMP(3),
  "approved_at" TIMESTAMP(3),
  "correction_requested_at" TIMESTAMP(3),
  "rejected_at" TIMESTAMP(3),
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "shift_reports_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "shift_reports_nonnegative_amounts_check" CHECK (
    "cash_sales" >= 0 AND "gcash_sales" >= 0 AND "maya_sales" >= 0 AND "card_sales" >= 0 AND
    "bank_transfer_sales" >= 0 AND "other_non_cash_sales" >= 0 AND "refunds" >= 0 AND "discounts" >= 0 AND
    "cash_refunds_paid" >= 0 AND "reported_sales_total" >= 0 AND "opening_cash" >= 0 AND
    ("counted_closing_cash" IS NULL OR "counted_closing_cash" >= 0)
  ),
  CONSTRAINT "shift_reports_revision_nonnegative_check" CHECK ("revision" >= 0 AND "version" > 0),
  CONSTRAINT "shift_reports_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "shift_reports_reporter_id_fkey" FOREIGN KEY ("reporter_id") REFERENCES "staff_users"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "shift_reports_reviewer_id_fkey" FOREIGN KEY ("reviewer_id") REFERENCES "staff_users"("id") ON DELETE SET NULL ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "shift_reports_idempotency_key_key" ON "shift_reports"("idempotency_key");
CREATE UNIQUE INDEX "shift_reports_branch_id_business_date_shift_type_key" ON "shift_reports"("branch_id", "business_date", "shift_type");
CREATE INDEX "shift_reports_branch_id_business_date_status_idx" ON "shift_reports"("branch_id", "business_date", "status");
CREATE INDEX "shift_reports_reporter_id_business_date_idx" ON "shift_reports"("reporter_id", "business_date");
CREATE INDEX "shift_reports_status_submitted_at_idx" ON "shift_reports"("status", "submitted_at");

CREATE TABLE "shift_expenses" (
  "id" TEXT NOT NULL,
  "report_id" TEXT NOT NULL,
  "category" "ShiftExpenseCategory" NOT NULL,
  "description" TEXT NOT NULL,
  "amount" DECIMAL(14,2) NOT NULL,
  "payment_method" "ShiftExpensePaymentMethod" NOT NULL,
  "payment_source" "ShiftExpensePaymentSource" NOT NULL,
  "notes" TEXT,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "shift_expenses_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "shift_expenses_amount_nonnegative_check" CHECK ("amount" >= 0),
  CONSTRAINT "shift_expenses_report_id_fkey" FOREIGN KEY ("report_id") REFERENCES "shift_reports"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "shift_expenses_report_id_category_idx" ON "shift_expenses"("report_id", "category");

CREATE TABLE "shift_cash_movements" (
  "id" TEXT NOT NULL,
  "report_id" TEXT NOT NULL,
  "movement_type" "ShiftCashMovementType" NOT NULL,
  "amount" DECIMAL(14,2) NOT NULL,
  "description" TEXT NOT NULL,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "shift_cash_movements_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "shift_cash_movements_amount_nonnegative_check" CHECK ("amount" >= 0),
  CONSTRAINT "shift_cash_movements_report_id_fkey" FOREIGN KEY ("report_id") REFERENCES "shift_reports"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "shift_cash_movements_report_id_movement_type_idx" ON "shift_cash_movements"("report_id", "movement_type");

CREATE TABLE "shift_sales_adjustments" (
  "id" TEXT NOT NULL,
  "report_id" TEXT NOT NULL,
  "direction" "ShiftSalesAdjustmentDirection" NOT NULL,
  "description" TEXT NOT NULL,
  "amount" DECIMAL(14,2) NOT NULL,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "shift_sales_adjustments_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "shift_sales_adjustments_amount_nonnegative_check" CHECK ("amount" >= 0),
  CONSTRAINT "shift_sales_adjustments_report_id_fkey" FOREIGN KEY ("report_id") REFERENCES "shift_reports"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "shift_sales_adjustments_report_id_direction_idx" ON "shift_sales_adjustments"("report_id", "direction");

CREATE TABLE "shift_report_revisions" (
  "id" TEXT NOT NULL,
  "report_id" TEXT NOT NULL,
  "revision" INTEGER NOT NULL,
  "author_id" TEXT NOT NULL,
  "snapshot_kind" TEXT NOT NULL DEFAULT 'submitted',
  "snapshot" JSONB NOT NULL,
  "submitted_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "shift_report_revisions_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "shift_report_revisions_report_id_fkey" FOREIGN KEY ("report_id") REFERENCES "shift_reports"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "shift_report_revisions_author_id_fkey" FOREIGN KEY ("author_id") REFERENCES "staff_users"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "shift_report_revisions_report_id_revision_snapshot_kind_key" ON "shift_report_revisions"("report_id", "revision", "snapshot_kind");
CREATE INDEX "shift_report_revisions_report_id_submitted_at_idx" ON "shift_report_revisions"("report_id", "submitted_at");

CREATE TABLE "shift_report_events" (
  "id" TEXT NOT NULL,
  "report_id" TEXT NOT NULL,
  "actor_id" TEXT NOT NULL,
  "from_status" "ShiftReportStatus",
  "to_status" "ShiftReportStatus" NOT NULL,
  "action" TEXT NOT NULL,
  "note" TEXT,
  "revision" INTEGER NOT NULL DEFAULT 0,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "shift_report_events_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "shift_report_events_report_id_fkey" FOREIGN KEY ("report_id") REFERENCES "shift_reports"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "shift_report_events_actor_id_fkey" FOREIGN KEY ("actor_id") REFERENCES "staff_users"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE INDEX "shift_report_events_report_id_created_at_idx" ON "shift_report_events"("report_id", "created_at");
CREATE INDEX "shift_report_events_actor_id_created_at_idx" ON "shift_report_events"("actor_id", "created_at");
