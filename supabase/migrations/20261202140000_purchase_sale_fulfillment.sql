ALTER TABLE "purchase" ADD COLUMN IF NOT EXISTS "paymentDone" boolean NOT NULL DEFAULT false;
ALTER TABLE "purchase" ADD COLUMN IF NOT EXISTS "deliveryDone" boolean NOT NULL DEFAULT false;
ALTER TABLE "sale" ADD COLUMN IF NOT EXISTS "paymentDone" boolean NOT NULL DEFAULT false;
ALTER TABLE "sale" ADD COLUMN IF NOT EXISTS "deliveryDone" boolean NOT NULL DEFAULT false;

CREATE INDEX IF NOT EXISTS "purchase_payment_done" ON "purchase" ("paymentDone");
CREATE INDEX IF NOT EXISTS "sale_payment_done" ON "sale" ("paymentDone");
