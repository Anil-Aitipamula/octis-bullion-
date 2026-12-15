ALTER TABLE "exchange_entry"
  ADD COLUMN IF NOT EXISTS "pendingInvoice" boolean NOT NULL DEFAULT false;
