CREATE TABLE "shift_report_product_sales" (
  "id" TEXT NOT NULL,
  "report_id" TEXT NOT NULL,
  "product_id" TEXT NOT NULL,
  "product_name_snapshot" TEXT NOT NULL,
  "quantity_sold" INTEGER NOT NULL,
  "unit_price" DECIMAL(12,2) NOT NULL,
  "line_total" DECIMAL(14,2) NOT NULL,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "shift_report_product_sales_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "shift_report_product_sales_values_check" CHECK (
    "quantity_sold" > 0 AND "unit_price" >= 0 AND "line_total" >= 0 AND
    "line_total" = "unit_price" * "quantity_sold"
  ),
  CONSTRAINT "shift_report_product_sales_report_id_fkey" FOREIGN KEY ("report_id")
    REFERENCES "shift_reports"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "shift_report_product_sales_product_id_fkey" FOREIGN KEY ("product_id")
    REFERENCES "products"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "shift_report_product_sales_report_id_product_id_key"
  ON "shift_report_product_sales"("report_id", "product_id");
CREATE INDEX "shift_report_product_sales_product_id_idx"
  ON "shift_report_product_sales"("product_id");
