ALTER TABLE "shift_report_product_sales"
  ADD COLUMN "kg" DECIMAL(10,3),
  ADD COLUMN "beginning_qty" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "produced_qty" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "pull_out_qty" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "delivery_out_qty" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "returns_in_qty" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "ending_balance" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "inventory_counted" BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN "opening_stock_source" TEXT NOT NULL DEFAULT 'manual',
  ADD COLUMN "opening_stock_explanation" TEXT,
  ADD COLUMN "discrepancy_explanation" TEXT;

ALTER TABLE "shift_report_product_sales"
  DROP CONSTRAINT "shift_report_product_sales_values_check",
  ADD CONSTRAINT "shift_report_product_sales_values_check" CHECK (
    "unit_price" >= 0 AND ABS("line_total") <= 999999999999.99 AND
    "line_total" = "unit_price" * "quantity_sold"
  );
