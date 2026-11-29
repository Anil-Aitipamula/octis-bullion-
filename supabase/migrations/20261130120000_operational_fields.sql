-- Additive columns and the operational register.
-- Invoice totals, refine profit, and interest formulas are unchanged.

ALTER TABLE sale_item ADD COLUMN IF NOT EXISTS quantity decimal(14,4);
ALTER TABLE sale_item ADD COLUMN IF NOT EXISTS unit varchar(40);
ALTER TABLE sale_item ADD COLUMN IF NOT EXISTS "calculatedWeight" decimal(14,4);
ALTER TABLE sale_item ADD COLUMN IF NOT EXISTS "tdsAmount" decimal(16,2);

ALTER TABLE rate_block ADD COLUMN IF NOT EXISTS origin varchar(191);
ALTER TABLE rate_block ADD COLUMN IF NOT EXISTS "bookingSide" varchar(20) NOT NULL DEFAULT 'SALE';
ALTER TABLE rate_block ADD COLUMN IF NOT EXISTS "deliveryLog" text;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'loan') THEN
    ALTER TABLE loan ADD COLUMN IF NOT EXISTS "pawnNumber" varchar(80);
    ALTER TABLE loan ADD COLUMN IF NOT EXISTS "bookNumber" varchar(80);
    ALTER TABLE loan ADD COLUMN IF NOT EXISTS village varchar(120);
    ALTER TABLE loan ADD COLUMN IF NOT EXISTS nominee varchar(191);
    ALTER TABLE loan ADD COLUMN IF NOT EXISTS "nomineeRelation" varchar(80);
    ALTER TABLE loan ADD COLUMN IF NOT EXISTS "paymentMode" varchar(40);
    ALTER TABLE loan ADD COLUMN IF NOT EXISTS "interestNote" text;
    ALTER TABLE loan ADD COLUMN IF NOT EXISTS "followUpNote" text;
    ALTER TABLE loan ADD COLUMN IF NOT EXISTS stage varchar(20) NOT NULL DEFAULT 'OPEN';
  END IF;
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'stock_closing') THEN
    ALTER TABLE stock_closing ADD COLUMN IF NOT EXISTS "adjustmentId" varchar(191);
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS operational_record (
  id varchar(191) PRIMARY KEY,
  kind varchar(40) NOT NULL,
  "recordNumber" varchar(100) NOT NULL UNIQUE,
  date timestamptz NOT NULL,
  "partyName" varchar(191),
  "counterpartyId" varchar(191),
  status varchar(40) NOT NULL DEFAULT 'OPEN',
  title varchar(191),
  detail text,
  weight decimal(14,4),
  amount decimal(16,2),
  "dueDate" date,
  reference varchar(191),
  "createdById" varchar(191) NOT NULL,
  "createdAt" timestamptz NOT NULL DEFAULT now(),
  "updatedAt" timestamptz NOT NULL DEFAULT now()
);
