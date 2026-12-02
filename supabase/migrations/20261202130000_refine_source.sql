CREATE TABLE IF NOT EXISTS "refine_source" (
  "id" varchar(191) PRIMARY KEY NOT NULL,
  "refineId" varchar(191) NOT NULL REFERENCES "refine_entry"("id") ON DELETE CASCADE,
  "exchangeItemId" varchar(191) NOT NULL,
  "exchangeId" varchar(191) NOT NULL,
  "metalId" varchar(191) NOT NULL,
  "purityId" varchar(191) NOT NULL,
  "grossWeight" numeric(14,4) NOT NULL,
  "outFine" numeric(14,4) NOT NULL,
  "actualFine" numeric(14,4) NOT NULL,
  "touch" numeric(12,4),
  "actualTouch" numeric(12,4),
  "createdAt" timestamp without time zone NOT NULL,
  "updatedAt" timestamp without time zone NOT NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS "refine_source_item" ON "refine_source" ("exchangeItemId");
CREATE INDEX IF NOT EXISTS "refine_source_refine" ON "refine_source" ("refineId");
CREATE INDEX IF NOT EXISTS "refine_source_exchange" ON "refine_source" ("exchangeId");

ALTER TABLE "refine_source" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE "refine_source" FROM anon, authenticated;
