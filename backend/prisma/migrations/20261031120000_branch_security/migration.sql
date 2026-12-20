ALTER TYPE "Status" ADD VALUE 'pending';
ALTER TYPE "UserRole" ADD VALUE 'owner';
ALTER TYPE "UserRole" ADD VALUE 'production_staff';

ALTER TABLE "branches"
  ADD COLUMN "owner_id" TEXT,
  ADD COLUMN "created_by_id" TEXT;
CREATE UNIQUE INDEX "branches_owner_id_key" ON "branches"("owner_id");
CREATE INDEX "branches_created_by_id_idx" ON "branches"("created_by_id");
ALTER TABLE "branches"
  ADD CONSTRAINT "branches_owner_id_fkey" FOREIGN KEY ("owner_id") REFERENCES "staff_users"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  ADD CONSTRAINT "branches_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "staff_users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

CREATE TABLE "branch_inventory_balances" (
  "id" TEXT NOT NULL,
  "branch_id" TEXT NOT NULL,
  "ingredient_id" TEXT NOT NULL,
  "quantity" DECIMAL(14,4) NOT NULL DEFAULT 0,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "branch_inventory_balances_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "branch_inventory_balances_branch_id_ingredient_id_key" ON "branch_inventory_balances"("branch_id", "ingredient_id");
CREATE INDEX "branch_inventory_balances_branch_id_updated_at_idx" ON "branch_inventory_balances"("branch_id", "updated_at");
ALTER TABLE "branch_inventory_balances"
  ADD CONSTRAINT "branch_inventory_balances_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "branch_inventory_balances_ingredient_id_fkey" FOREIGN KEY ("ingredient_id") REFERENCES "ingredients"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE TABLE "account_activation_tokens" (
  "id" TEXT NOT NULL,
  "user_id" TEXT NOT NULL,
  "token_hash" TEXT NOT NULL,
  "purpose" TEXT NOT NULL DEFAULT 'activation',
  "expires_at" TIMESTAMP(3) NOT NULL,
  "consumed_at" TIMESTAMP(3),
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "account_activation_tokens_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "account_activation_tokens_token_hash_key" ON "account_activation_tokens"("token_hash");
CREATE INDEX "account_activation_tokens_user_id_expires_at_idx" ON "account_activation_tokens"("user_id", "expires_at");
ALTER TABLE "account_activation_tokens"
  ADD CONSTRAINT "account_activation_tokens_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "staff_users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "account_audit_events" (
  "id" TEXT NOT NULL,
  "actor_id" TEXT,
  "target_user_id" TEXT,
  "branch_id" TEXT,
  "action" TEXT NOT NULL,
  "details" JSONB,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "account_audit_events_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "account_audit_events_target_user_id_created_at_idx" ON "account_audit_events"("target_user_id", "created_at");
CREATE INDEX "account_audit_events_branch_id_created_at_idx" ON "account_audit_events"("branch_id", "created_at");
ALTER TABLE "account_audit_events"
  ADD CONSTRAINT "account_audit_events_actor_id_fkey" FOREIGN KEY ("actor_id") REFERENCES "staff_users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
