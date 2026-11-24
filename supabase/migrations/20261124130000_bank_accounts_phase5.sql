-- Phase 5: named shop-bank accounts and append-only payment ledger entries.
CREATE TABLE IF NOT EXISTS "bank_account" (
  "id" varchar(191) PRIMARY KEY NOT NULL, "account_name" varchar(191) NOT NULL, "bank_name" varchar(191) NOT NULL,
  "account_reference" varchar(64) NOT NULL UNIQUE, "opening_balance" numeric(16,2) NOT NULL DEFAULT 0, "is_active" boolean NOT NULL DEFAULT true,
  "created_at" timestamp without time zone NOT NULL, "updated_at" timestamp without time zone NOT NULL
);
ALTER TABLE "payment" ADD COLUMN IF NOT EXISTS "bank_account_id" varchar(191) REFERENCES "bank_account"("id") ON DELETE RESTRICT;
CREATE INDEX IF NOT EXISTS "payment_bank_account" ON "payment" ("bank_account_id");
CREATE TYPE "enum_bank_ledger_entry_type" AS ENUM ('POSTING', 'REVERSAL');
CREATE TYPE "enum_bank_ledger_direction" AS ENUM ('CREDIT', 'DEBIT');
CREATE TABLE IF NOT EXISTS "bank_ledger" (
  "id" varchar(191) PRIMARY KEY NOT NULL, "bank_account_id" varchar(191) NOT NULL REFERENCES "bank_account"("id") ON DELETE RESTRICT,
  "payment_id" varchar(191) NOT NULL REFERENCES "payment"("id") ON DELETE RESTRICT, "entry_type" "enum_bank_ledger_entry_type" NOT NULL,
  "direction" "enum_bank_ledger_direction" NOT NULL, "amount" numeric(16,2) NOT NULL, "entry_date" timestamp without time zone NOT NULL,
  "created_at" timestamp without time zone NOT NULL, UNIQUE ("payment_id", "entry_type")
);
CREATE INDEX IF NOT EXISTS "bank_ledger_account_date" ON "bank_ledger" ("bank_account_id", "entry_date");
ALTER TABLE "bank_account" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "bank_ledger" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE "bank_account", "bank_ledger" FROM anon, authenticated;
