ALTER TYPE "InventoryTxnType" ADD VALUE 'adjustment_out';

ALTER TABLE "branch_inventory_balances"
  ADD COLUMN "reorder_point" DECIMAL(14,4) NOT NULL DEFAULT 0,
  ADD COLUMN "safety_stock" DECIMAL(14,4),
  ADD COLUMN "is_reconciled" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "reconciled_at" TIMESTAMP(3),
  ADD COLUMN "reconciled_by_id" TEXT;

CREATE INDEX "branch_inventory_balances_branch_id_is_reconciled_updated_at_idx"
  ON "branch_inventory_balances"("branch_id", "is_reconciled", "updated_at");
CREATE INDEX "branch_inventory_balances_reconciled_by_id_idx"
  ON "branch_inventory_balances"("reconciled_by_id");

ALTER TABLE "branch_inventory_balances"
  ADD CONSTRAINT "branch_inventory_balances_reconciled_by_id_fkey"
  FOREIGN KEY ("reconciled_by_id") REFERENCES "staff_users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "inventory_transactions"
  ADD COLUMN "created_by_id" TEXT;
CREATE INDEX "inventory_transactions_created_by_id_created_at_idx"
  ON "inventory_transactions"("created_by_id", "created_at");
ALTER TABLE "inventory_transactions"
  ADD CONSTRAINT "inventory_transactions_created_by_id_fkey"
  FOREIGN KEY ("created_by_id") REFERENCES "staff_users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
