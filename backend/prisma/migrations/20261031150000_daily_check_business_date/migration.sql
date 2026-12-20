-- Preserve each original check_date timestamp. Add a separately normalized
-- UTC business date so historical timestamps cannot bypass day-level uniqueness.
DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM "inventory_checks"
    GROUP BY "branch_id", "item_type", "item_id", date_trunc('day', "check_date" AT TIME ZONE 'UTC')
    HAVING COUNT(*) > 1
  ) THEN
    RAISE EXCEPTION 'Daily inventory checks contain same-day duplicates; keep the original rows and resolve them through an auditable correction workflow before applying this migration.';
  END IF;
END $$;

ALTER TABLE "inventory_checks" ADD COLUMN "business_date" TIMESTAMP(3);
UPDATE "inventory_checks"
SET "business_date" = (date_trunc('day', "check_date" AT TIME ZONE 'UTC') AT TIME ZONE 'UTC');
ALTER TABLE "inventory_checks" ALTER COLUMN "business_date" SET NOT NULL;

DROP INDEX "inventory_checks_branch_id_item_type_item_id_check_date_key";
CREATE UNIQUE INDEX "inventory_checks_branch_id_item_type_item_id_business_date_key"
  ON "inventory_checks"("branch_id", "item_type", "item_id", "business_date");
