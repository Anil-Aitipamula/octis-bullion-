-- Persist overpayment write-off on payment and link excess waivers to their payment voucher

ALTER TABLE payment
  ADD COLUMN IF NOT EXISTS excess_write_off_amount numeric(16,2) NOT NULL DEFAULT 0;

ALTER TABLE party_write_off
  ADD COLUMN IF NOT EXISTS "paymentId" varchar(191);

CREATE INDEX IF NOT EXISTS idx_party_write_off_payment
  ON party_write_off ("paymentId");
