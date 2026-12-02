-- Exchange settlement: Cash/Bank mode + optional bank account for Payment + BankLedger sync
ALTER TABLE exchange_entry
  ADD COLUMN IF NOT EXISTS "paymentMode" VARCHAR(32) DEFAULT 'CASH',
  ADD COLUMN IF NOT EXISTS "bankAccountId" VARCHAR(191);
