-- Additive workflow history. Apply only after review. This file is not executed by the app.
ALTER TABLE payment ADD COLUMN IF NOT EXISTS cheque_status VARCHAR(40) NULL;

CREATE TABLE IF NOT EXISTS cheque_event (
  id VARCHAR(191) PRIMARY KEY,
  payment_id VARCHAR(191) NOT NULL,
  previous_state VARCHAR(40),
  new_state VARCHAR(40) NOT NULL,
  actor_id VARCHAR(191) NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS loan_stage_history (
  id VARCHAR(191) PRIMARY KEY,
  "loanId" VARCHAR(191) NOT NULL,
  "previousStage" VARCHAR(20),
  "newStage" VARCHAR(20) NOT NULL,
  "actionDetail" TEXT,
  "actorId" VARCHAR(191) NOT NULL,
  "createdAt" TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

ALTER TABLE operational_record ADD COLUMN IF NOT EXISTS "metalId" VARCHAR(191);
ALTER TABLE operational_record ADD COLUMN IF NOT EXISTS "purityId" VARCHAR(191);
ALTER TABLE operational_record ADD COLUMN IF NOT EXISTS "ratePerGram" NUMERIC(14,4);
ALTER TABLE operational_record ADD COLUMN IF NOT EXISTS "fulfilledWeight" NUMERIC(14,4) NOT NULL DEFAULT 0;
ALTER TABLE operational_record ADD COLUMN IF NOT EXISTS "linkedSaleId" VARCHAR(191);

CREATE TABLE IF NOT EXISTS operational_event (
  id VARCHAR(191) PRIMARY KEY,
  "recordId" VARCHAR(191) NOT NULL,
  action VARCHAR(40) NOT NULL,
  "previousStatus" VARCHAR(40),
  "newStatus" VARCHAR(40),
  detail TEXT,
  "saleId" VARCHAR(191),
  weight NUMERIC(14,4),
  "actorId" VARCHAR(191) NOT NULL,
  "createdAt" TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS operational_link (
  id VARCHAR(191) PRIMARY KEY,
  "recordId" VARCHAR(191) NOT NULL,
  "saleId" VARCHAR(191) NOT NULL,
  weight NUMERIC(14,4) NOT NULL,
  status VARCHAR(20) NOT NULL DEFAULT 'ACTIVE',
  "actorId" VARCHAR(191) NOT NULL,
  "createdAt" TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE ("recordId", "saleId")
);
