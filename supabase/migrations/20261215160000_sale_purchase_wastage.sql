-- Wastage (₹) on sale lines and purchases, added into the taxable bill.
ALTER TABLE "sale_item"
  ADD COLUMN IF NOT EXISTS "wastage" numeric(16,2);

ALTER TABLE "purchase"
  ADD COLUMN IF NOT EXISTS "wastage" numeric(16,2);
