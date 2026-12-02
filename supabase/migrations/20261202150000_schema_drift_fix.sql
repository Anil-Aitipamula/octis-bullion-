-- Columns present in Sequelize models but missing from earlier hosted schema dumps.
ALTER TABLE "stock_movement" ADD COLUMN IF NOT EXISTS "refineId" varchar(191);
ALTER TABLE "audit_log" ADD COLUMN IF NOT EXISTS "metalId" varchar(191);
ALTER TABLE "audit_log" ADD COLUMN IF NOT EXISTS "purityId" varchar(191);
ALTER TABLE "exchange_entry" ADD COLUMN IF NOT EXISTS "targetFineWeight" numeric(14,4);
ALTER TABLE "refine_entry" ADD COLUMN IF NOT EXISTS "status" varchar(16) NOT NULL DEFAULT 'DRAFT';
ALTER TABLE "refine_entry" ADD COLUMN IF NOT EXISTS "cancelReason" text;
ALTER TABLE "refine_entry" ADD COLUMN IF NOT EXISTS "cancelledAt" timestamp without time zone;
