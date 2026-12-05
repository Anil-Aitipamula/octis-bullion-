-- GST (% + ₹) and purchase discount for bill breakup
ALTER TABLE "purchase"
  ADD COLUMN IF NOT EXISTS "discountAmount" numeric(16,2);

ALTER TABLE "purchase"
  ADD COLUMN IF NOT EXISTS "gstPct" numeric(5,2);

ALTER TABLE "purchase"
  ADD COLUMN IF NOT EXISTS "gstAmount" numeric(16,2);

ALTER TABLE "sale_item"
  ADD COLUMN IF NOT EXISTS "gstPct" numeric(5,2);

ALTER TABLE "sale_item"
  ADD COLUMN IF NOT EXISTS "gstAmount" numeric(16,2);

ALTER TABLE "exchange_entry"
  ADD COLUMN IF NOT EXISTS "gstPct" numeric(5,2);

ALTER TABLE "exchange_entry"
  ADD COLUMN IF NOT EXISTS "gstAmount" numeric(16,2);
