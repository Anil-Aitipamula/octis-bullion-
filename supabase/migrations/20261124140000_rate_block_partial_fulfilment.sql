ALTER TABLE "rate_block" ADD COLUMN IF NOT EXISTS "fulfilledWeightGrams" numeric(14,4) NOT NULL DEFAULT 0;
