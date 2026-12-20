-- Keep historical rows intact. Refuse to apply the business-key constraint if
-- duplicate branch/item/date rows are discovered at migration time.
DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM "inventory_checks"
    GROUP BY "branch_id", "item_type", "item_id", "check_date"
    HAVING COUNT(*) > 1
  ) THEN
    RAISE EXCEPTION 'Duplicate daily inventory checks exist; resolve them through an auditable correction workflow before applying this migration.';
  END IF;
END $$;

ALTER TABLE "inventory_checks" ADD COLUMN "idempotency_key" TEXT;
CREATE UNIQUE INDEX "inventory_checks_idempotency_key_key"
  ON "inventory_checks"("idempotency_key");
CREATE UNIQUE INDEX "inventory_checks_branch_id_item_type_item_id_check_date_key"
  ON "inventory_checks"("branch_id", "item_type", "item_id", "check_date");
