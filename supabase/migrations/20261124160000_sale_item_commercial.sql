-- Application connections are intentionally read/write only. Keep this
-- commercial sale schema in migrations rather than issuing DDL at request time.
ALTER TABLE "sale_item"
  ADD COLUMN IF NOT EXISTS "origin" varchar(191),
  ADD COLUMN IF NOT EXISTS "discountAmount" numeric(16,2),
  ADD COLUMN IF NOT EXISTS "otherCharges" numeric(16,2);

CREATE TABLE IF NOT EXISTS "sale_rate_history" (
  "id" varchar(191) PRIMARY KEY NOT NULL,
  "saleId" varchar(191) NOT NULL REFERENCES "sale"("id") ON DELETE RESTRICT,
  "lineNumber" integer NOT NULL,
  "previousRatePerGram" numeric(12,4) NOT NULL,
  "previousTotalAmount" numeric(16,2) NOT NULL,
  "newRatePerGram" numeric(12,4) NOT NULL,
  "newTotalAmount" numeric(16,2) NOT NULL,
  "provisionalRate" numeric(12,4),
  "fixingNotes" text,
  "actorId" varchar(191) NOT NULL,
  "createdAt" timestamp without time zone NOT NULL
);
CREATE INDEX IF NOT EXISTS "sale_rate_history_sale" ON "sale_rate_history" ("saleId");
ALTER TABLE "sale_rate_history" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE "sale_rate_history" FROM anon, authenticated;

-- Preserve the pre-multi-line sale behaviour for records created before
-- sale_item was introduced. The deterministic identifier makes reapplication safe.
INSERT INTO "sale_item" (
  "id", "saleId", "lineNumber", "metalId", "purityId", "weightGrams",
  "ratePerGram", "totalAmount", "makingCharge", "createdAt", "updatedAt"
)
SELECT
  md5(s."id" || ':1'), s."id", 1, s."metalId", s."purityId", s."weightGrams",
  s."ratePerGram", s."totalAmount", s."makingCharge", CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM "sale" s
WHERE NOT EXISTS (
  SELECT 1 FROM "sale_item" si WHERE si."saleId" = s."id"
);
