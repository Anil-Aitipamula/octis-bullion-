-- Per-item making / wastage / additional charges on exchange lines.
ALTER TABLE "exchange_item"
  ADD COLUMN IF NOT EXISTS "makingCharges" numeric(16,2),
  ADD COLUMN IF NOT EXISTS "wastage" numeric(12,4),
  ADD COLUMN IF NOT EXISTS "additionalCharges" numeric(16,2);
