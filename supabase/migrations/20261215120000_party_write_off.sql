-- Party Write-Off table + invoice writeOffAmount columns (idempotent Postgres migration)
CREATE TABLE IF NOT EXISTS party_write_off (
  id varchar(191) PRIMARY KEY,
  "writeOffNumber" varchar(100) NOT NULL UNIQUE,
  "counterpartyId" varchar(191) NOT NULL,
  book varchar(24) NOT NULL,
  amount numeric(16,2) NOT NULL,
  date timestamptz NOT NULL DEFAULT now(),
  "saleId" varchar(191),
  "purchaseId" varchar(191),
  "exchangeId" varchar(191),
  reason varchar(255),
  status varchar(16) NOT NULL DEFAULT 'POSTED',
  "cancelledAt" timestamptz,
  "cancelledById" varchar(191),
  "cancelReason" varchar(255),
  "createdById" varchar(191) NOT NULL,
  "createdAt" timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_party_write_off_party ON party_write_off ("counterpartyId", status);
CREATE INDEX IF NOT EXISTS idx_party_write_off_book ON party_write_off (book);
CREATE INDEX IF NOT EXISTS idx_party_write_off_date ON party_write_off (date);

ALTER TABLE sale ADD COLUMN IF NOT EXISTS "writeOffAmount" numeric(16,2) NOT NULL DEFAULT 0;
ALTER TABLE purchase ADD COLUMN IF NOT EXISTS "writeOffAmount" numeric(16,2) NOT NULL DEFAULT 0;
ALTER TABLE exchange_entry ADD COLUMN IF NOT EXISTS "writeOffAmount" numeric(16,2) NOT NULL DEFAULT 0;
