-- Purchase making charge (MC) — metal total + MC = invoice total
ALTER TABLE "purchase"
  ADD COLUMN IF NOT EXISTS "makingCharge" numeric(16,2);

ALTER TABLE "purchase"
  ADD COLUMN IF NOT EXISTS "paymentDone" boolean NOT NULL DEFAULT false;

ALTER TABLE "purchase"
  ADD COLUMN IF NOT EXISTS "deliveryDone" boolean NOT NULL DEFAULT false;
