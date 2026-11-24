-- Phase 4 Refine: preserve legacy input/output fields and add optional context.
-- No financial, outstanding, payment, or stock posting is introduced by this migration.
ALTER TABLE "refine_entry"
  ADD COLUMN IF NOT EXISTS "inputMetalId" varchar(191),
  ADD COLUMN IF NOT EXISTS "outputMetalId" varchar(191),
  ADD COLUMN IF NOT EXISTS "inputPurityId" varchar(191),
  ADD COLUMN IF NOT EXISTS "outputPurityId" varchar(191),
  ADD COLUMN IF NOT EXISTS "inputWeight" numeric(14,4),
  ADD COLUMN IF NOT EXISTS "refiningCharge" numeric(16,2),
  ADD COLUMN IF NOT EXISTS "reference" varchar(191),
  ADD COLUMN IF NOT EXISTS "notes" text;

CREATE TYPE "enum_refine_pl_transfer_status" AS ENUM ('PENDING_APPROVAL', 'CANCELLED');

CREATE TABLE IF NOT EXISTS "refine_pl_transfer" (
  "id" varchar(191) PRIMARY KEY NOT NULL,
  "refineId" varchar(191) NOT NULL REFERENCES "refine_entry"("id") ON DELETE RESTRICT,
  "transferDate" timestamp without time zone NOT NULL,
  "amount" numeric(16,2) NOT NULL,
  "destinationAccount" varchar(191) NOT NULL,
  "status" "enum_refine_pl_transfer_status" NOT NULL DEFAULT 'PENDING_APPROVAL',
  "reference" varchar(191),
  "notes" text,
  "cancelReason" text,
  "cancelledAt" timestamp without time zone,
  "createdById" varchar(191) NOT NULL,
  "createdAt" timestamp without time zone NOT NULL,
  "updatedAt" timestamp without time zone NOT NULL
);
CREATE INDEX IF NOT EXISTS "refine_pl_transfer_refine" ON "refine_pl_transfer" ("refineId");
CREATE INDEX IF NOT EXISTS "refine_pl_transfer_status" ON "refine_pl_transfer" ("status");
ALTER TABLE "refine_pl_transfer" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE "refine_pl_transfer" FROM anon, authenticated;
