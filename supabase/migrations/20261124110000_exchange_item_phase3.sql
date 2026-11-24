-- Phase 3 Exchange: item-level classification and rate capture.
-- Nullable columns preserve every historical voucher and retain the legacy
-- voucher-level metal/purity/rate fields as the fallback for older entries.
ALTER TABLE "exchange_item"
  ADD COLUMN IF NOT EXISTS "metalId" varchar(191),
  ADD COLUMN IF NOT EXISTS "purityId" varchar(191),
  ADD COLUMN IF NOT EXISTS "applicableRate" numeric(12,4),
  ADD COLUMN IF NOT EXISTS "metalValue" numeric(16,2);
