-- Bill-wise writeOff on payment vouchers + Book for tracking columns on purchase and sale
ALTER TABLE payment ADD COLUMN IF NOT EXISTS write_off_amount numeric(16,2) NOT NULL DEFAULT 0;

ALTER TABLE purchase ADD COLUMN IF NOT EXISTS "bookedForCounterpartyId" varchar(191);
ALTER TABLE purchase ADD COLUMN IF NOT EXISTS "bookedForName" varchar(191);

ALTER TABLE sale ADD COLUMN IF NOT EXISTS "bookedForCounterpartyId" varchar(191);
ALTER TABLE sale ADD COLUMN IF NOT EXISTS "bookedForName" varchar(191);

CREATE INDEX IF NOT EXISTS idx_purchase_booked_for ON purchase ("bookedForCounterpartyId");
CREATE INDEX IF NOT EXISTS idx_sale_booked_for ON sale ("bookedForCounterpartyId");
