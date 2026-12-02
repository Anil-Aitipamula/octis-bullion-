ALTER TABLE "counterparty" ADD COLUMN IF NOT EXISTS "city" varchar(100);
ALTER TABLE "counterparty" ADD COLUMN IF NOT EXISTS "whatsapp" varchar(50);
ALTER TABLE "counterparty" ADD COLUMN IF NOT EXISTS "partyTypes" jsonb;
ALTER TABLE "counterparty" ADD COLUMN IF NOT EXISTS "vendorCode" varchar(20);
ALTER TABLE "counterparty" ADD COLUMN IF NOT EXISTS "vendorType" varchar(30);
ALTER TABLE "counterparty" ADD COLUMN IF NOT EXISTS "tags" jsonb;
