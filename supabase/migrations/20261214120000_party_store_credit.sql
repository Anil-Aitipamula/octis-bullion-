-- Customer store credit & vendor credit balances, invoice credit tracking, and append-only credit ledger.
ALTER TABLE counterparty
  ADD COLUMN IF NOT EXISTS "storeCreditBalance" numeric(16,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS "vendorCreditBalance" numeric(16,2) NOT NULL DEFAULT 0;

ALTER TABLE sale
  ADD COLUMN IF NOT EXISTS "creditUsed" numeric(16,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS "excessCredit" numeric(16,2) NOT NULL DEFAULT 0;

ALTER TABLE purchase
  ADD COLUMN IF NOT EXISTS "creditUsed" numeric(16,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS "excessCredit" numeric(16,2) NOT NULL DEFAULT 0;

ALTER TABLE exchange_entry
  ADD COLUMN IF NOT EXISTS "creditUsed" numeric(16,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS "excessCredit" numeric(16,2) NOT NULL DEFAULT 0;

CREATE TABLE IF NOT EXISTS party_credit_entry (
  id varchar(191) PRIMARY KEY,
  "counterpartyId" varchar(191) NOT NULL,
  "creditBook" varchar(16) NOT NULL,
  "entryType" varchar(24) NOT NULL,
  amount numeric(16,2) NOT NULL,
  "balanceAfter" numeric(16,2) NOT NULL,
  "saleId" varchar(191),
  "purchaseId" varchar(191),
  "exchangeId" varchar(191),
  "paymentId" varchar(191),
  reference varchar(120),
  description varchar(255),
  "createdById" varchar(191) NOT NULL,
  "createdAt" timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_party_credit_party_book ON party_credit_entry ("counterpartyId", "creditBook");
CREATE INDEX IF NOT EXISTS idx_party_credit_sale ON party_credit_entry ("saleId");
CREATE INDEX IF NOT EXISTS idx_party_credit_purchase ON party_credit_entry ("purchaseId");
CREATE INDEX IF NOT EXISTS idx_party_credit_exchange ON party_credit_entry ("exchangeId");
CREATE INDEX IF NOT EXISTS idx_party_credit_payment ON party_credit_entry ("paymentId");
