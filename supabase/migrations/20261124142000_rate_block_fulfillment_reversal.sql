ALTER TABLE "rate_block_fulfillment" ADD COLUMN IF NOT EXISTS "status" varchar(16) NOT NULL DEFAULT 'ACTIVE';
ALTER TABLE "rate_block_fulfillment" ADD COLUMN IF NOT EXISTS "reversed_at" timestamp without time zone;
