-- Generated from bullion_db. Do not apply to bullion_test_db.
-- Wall-clock timestamps stay "timestamp without time zone" so MariaDB DATETIME values are not shifted.
-- Primary keys stay varchar. They are not converted to uuid.
-- Apply with the direct Supabase connection, then load data with scripts/migrate-mysql-to-postgres.ts.
-- This file does not copy rows.

DO $$ BEGIN
  CREATE TYPE "enum_audit_log_action" AS ENUM ('CREATE', 'UPDATE', 'CANCEL', 'ACTIVATE', 'DEACTIVATE', 'POST');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE "enum_cash_closing_shift" AS ENUM ('MORNING', 'EVENING', 'FULL_DAY');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE "enum_cash_closing_status" AS ENUM ('BALANCED', 'EXCESS', 'SHORTAGE');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE "enum_counterparty_type" AS ENUM ('SUPPLIER', 'CUSTOMER', 'BOTH');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE "enum_counterparty_partykind" AS ENUM ('INDIVIDUAL', 'ORGANISATION');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE "enum_exchange_entry_mode" AS ENUM ('EXCHANGE', 'PURCHASE', 'SELL');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE "enum_exchange_entry_status" AS ENUM ('DRAFT', 'POSTED', 'CANCELLED');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE "enum_metal_type" AS ENUM ('GOLD', 'SILVER');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE "enum_metal_denomination_type" AS ENUM ('BAR', 'COIN');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE "enum_party_settlements_metaldirection" AS ENUM ('DELIVER_TO_PARTY', 'RECEIVE_FROM_PARTY');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE "enum_party_settlements_cashdirection" AS ENUM ('PAY_TO_PARTY', 'RECEIVE_FROM_PARTY');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE "enum_party_settlements_paymentmode" AS ENUM ('CASH', 'BANK_TRANSFER', 'UPI', 'CHEQUE', 'RTGS_NEFT', 'OTHER');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE "enum_party_settlements_status" AS ENUM ('POSTED', 'CANCELLED');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE "enum_payment_type" AS ENUM ('PAYMENT_MADE', 'PAYMENT_RECEIVED');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE "enum_payment_payment_mode" AS ENUM ('CASH', 'BANK_TRANSFER', 'UPI', 'CHEQUE', 'RTGS_NEFT', 'OTHER');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE "enum_payment_status" AS ENUM ('POSTED', 'CANCELLED');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE "enum_purchase_paymentmode" AS ENUM ('CASH', 'UPI', 'BANK_TRANSFER', 'CARD', 'CHEQUE', 'OTHER');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE "enum_purchase_status" AS ENUM ('DRAFT', 'POSTED', 'CANCELLED');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE "enum_purchase_ratetype" AS ENUM ('FIXED', 'UNFIXED');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE "enum_purchase_ratestatus" AS ENUM ('FIXED', 'UNFIXED');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE "enum_rate_block_status" AS ENUM ('ACTIVE', 'FULFILLED', 'EXPIRED', 'CANCELLED');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE "enum_sale_paymentmode" AS ENUM ('CASH', 'UPI', 'BANK_TRANSFER', 'CARD', 'CHEQUE', 'OTHER');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE "enum_sale_status" AS ENUM ('DRAFT', 'POSTED', 'CANCELLED');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE "enum_sale_ratetype" AS ENUM ('FIXED', 'UNFIXED');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE "enum_sale_ratestatus" AS ENUM ('FIXED', 'UNFIXED');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE "enum_stock_adjustment_direction" AS ENUM ('INCREASE', 'DECREASE');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE "enum_stock_adjustment_status" AS ENUM ('DRAFT', 'POSTED', 'CANCELLED');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE "enum_stock_movement_movementtype" AS ENUM ('OPENING', 'PURCHASE', 'PURCHASE_CANCEL', 'SALE', 'SALE_CANCEL', 'ADJUSTMENT_INCREASE', 'ADJUSTMENT_DECREASE', 'EXCHANGE_RECEIPT', 'EXCHANGE_RECEIPT_CANCEL', 'EXCHANGE_ISSUE', 'EXCHANGE_ISSUE_CANCEL');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE "enum_user_role" AS ENUM ('ADMIN', 'STAFF');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

CREATE TABLE IF NOT EXISTS "account" (
  "id" varchar(191) PRIMARY KEY NOT NULL,
  "accountId" varchar(191) NOT NULL,
  "providerId" varchar(191) NOT NULL,
  "userId" varchar(191) NOT NULL,
  "accessToken" text,
  "refreshToken" text,
  "idToken" text,
  "accessTokenExpiresAt" timestamp without time zone,
  "refreshTokenExpiresAt" timestamp without time zone,
  "scope" varchar(255),
  "password" varchar(255),
  "createdAt" timestamp without time zone NOT NULL,
  "updatedAt" timestamp without time zone NOT NULL
);

CREATE TABLE IF NOT EXISTS "app_setting" (
  "key" varchar(191) PRIMARY KEY NOT NULL,
  "value" text NOT NULL
);

CREATE TABLE IF NOT EXISTS "audit_log" (
  "id" varchar(191) PRIMARY KEY NOT NULL,
  "action" "enum_audit_log_action" NOT NULL,
  "entityType" varchar(100) NOT NULL,
  "entityId" varchar(191) NOT NULL,
  "prevState" text,
  "nextState" text,
  "description" text,
  "actorId" varchar(191) NOT NULL,
  "purchaseId" varchar(191),
  "saleId" varchar(191),
  "adjustmentId" varchar(191),
  "createdAt" timestamp without time zone NOT NULL
);

CREATE TABLE IF NOT EXISTS "cash_closing" (
  "id" varchar(191) PRIMARY KEY NOT NULL,
  "closingDate" date NOT NULL,
  "shift" "enum_cash_closing_shift" DEFAULT 'FULL_DAY',
  "openingBalance" numeric(16,2) DEFAULT 0.00,
  "totalCashReceived" numeric(16,2) NOT NULL,
  "totalCashPaid" numeric(16,2) NOT NULL,
  "expectedBalance" numeric(16,2) NOT NULL,
  "physicalBalance" numeric(16,2) NOT NULL,
  "difference" numeric(16,2) DEFAULT 0.00,
  "status" "enum_cash_closing_status" NOT NULL,
  "denominations" text NOT NULL,
  "notes" text,
  "closedById" varchar(191) NOT NULL,
  "createdAt" timestamp without time zone NOT NULL,
  "updatedAt" timestamp without time zone NOT NULL
);

CREATE TABLE IF NOT EXISTS "counterparty" (
  "id" varchar(191) PRIMARY KEY NOT NULL,
  "name" varchar(191) NOT NULL,
  "phone" varchar(50),
  "email" varchar(191),
  "address" text,
  "type" "enum_counterparty_type" NOT NULL,
  "isActive" boolean DEFAULT true,
  "notes" text,
  "createdAt" timestamp without time zone NOT NULL,
  "updatedAt" timestamp without time zone NOT NULL,
  "partyKind" "enum_counterparty_partykind" NOT NULL DEFAULT 'INDIVIDUAL',
  "firstName" varchar(100),
  "middleName" varchar(100),
  "lastName" varchar(100),
  "fullName" varchar(191),
  "alias" varchar(191),
  "serialNumber" varchar(50),
  "contact2" varchar(50),
  "reference" varchar(191),
  "state" varchar(100),
  "district" varchar(100),
  "taluka" varchar(100),
  "village" varchar(100),
  "pinCode" varchar(6),
  "pan" varchar(10),
  "aadhaar" varchar(12),
  "gstin" varchar(15),
  "occupation" varchar(100),
  "dateOfBirth" date,
  "anniversaryDate" date,
  "referenceBy" varchar(191),
  "communication" text,
  "creditLimit" numeric(16,2),
  "openingBalanceDate" date,
  "openingDebit" numeric(16,2),
  "openingCredit" numeric(16,2),
  "bankName" varchar(191),
  "ifsc" varchar(11),
  "accountNumber" varchar(30),
  "branch" varchar(191),
  "isVip" boolean NOT NULL DEFAULT false,
  "event" varchar(191),
  "udhariType" varchar(100),
  "averageRate" numeric(12,4)
);

CREATE TABLE IF NOT EXISTS "exchange_entry" (
  "id" varchar(191) PRIMARY KEY NOT NULL,
  "voucherNumber" varchar(100) NOT NULL,
  "date" timestamp without time zone NOT NULL,
  "metalId" varchar(191) NOT NULL,
  "purityId" varchar(191),
  "counterpartyId" varchar(191),
  "partyName" varchar(191) NOT NULL,
  "contactNumber" varchar(50),
  "ledgerAction" varchar(191),
  "mode" "enum_exchange_entry_mode" NOT NULL,
  "makingType" varchar(100),
  "makingAmount" numeric(16,2),
  "grossWeight" numeric(14,4) NOT NULL,
  "fineWeight" numeric(14,4),
  "purchaseRate" numeric(12,4),
  "purchaseDiscount" numeric(16,2),
  "purchaseReceipt" numeric(16,2),
  "sellRate" numeric(12,4),
  "sellDiscount" numeric(16,2),
  "sellCharges" numeric(16,2),
  "sellReceipt" numeric(16,2),
  "status" "enum_exchange_entry_status" NOT NULL,
  "cancelReason" text,
  "cancelledAt" timestamp without time zone,
  "createdById" varchar(191) NOT NULL,
  "createdAt" timestamp without time zone NOT NULL,
  "updatedAt" timestamp without time zone NOT NULL
);

CREATE TABLE IF NOT EXISTS "exchange_item" (
  "id" varchar(191) PRIMARY KEY NOT NULL,
  "exchangeId" varchar(191) NOT NULL,
  "lineNumber" integer NOT NULL,
  "itemCode" varchar(100),
  "itemName" varchar(191),
  "metalId" varchar(191),
  "purityId" varchar(191),
  "grossWeight" numeric(14,4) NOT NULL,
  "touch" numeric(12,4),
  "point" numeric(12,4),
  "actualTouch" numeric(12,4),
  "fineWeight" numeric(14,4),
  "createdAt" timestamp without time zone NOT NULL,
  "updatedAt" timestamp without time zone NOT NULL
);

CREATE TABLE IF NOT EXISTS "metal" (
  "id" varchar(191) PRIMARY KEY NOT NULL,
  "code" varchar(50) NOT NULL,
  "name" varchar(100) NOT NULL,
  "type" "enum_metal_type" NOT NULL,
  "isActive" boolean DEFAULT true,
  "createdAt" timestamp without time zone NOT NULL,
  "updatedAt" timestamp without time zone NOT NULL
);

CREATE TABLE IF NOT EXISTS "metal_denomination" (
  "id" varchar(191) PRIMARY KEY NOT NULL,
  "metalId" varchar(191) NOT NULL,
  "purityId" varchar(191) NOT NULL,
  "type" "enum_metal_denomination_type" NOT NULL DEFAULT 'BAR',
  "name" varchar(191) NOT NULL,
  "weightGrams" numeric(14,4) NOT NULL,
  "premiumAmount" numeric(10,2) DEFAULT 0.00,
  "isActive" boolean DEFAULT true,
  "createdAt" timestamp without time zone NOT NULL,
  "updatedAt" timestamp without time zone NOT NULL
);

CREATE TABLE IF NOT EXISTS "metal_rate" (
  "id" varchar(191) PRIMARY KEY NOT NULL,
  "metalId" varchar(191) NOT NULL,
  "purityId" varchar(191) NOT NULL,
  "buyRate" numeric(12,4) NOT NULL,
  "sellRate" numeric(12,4) NOT NULL,
  "mcxBenchmarkRate" numeric(12,4),
  "usdOunceRate" numeric(12,4),
  "usdInrRate" numeric(10,4),
  "customsDutyPct" numeric(5,2) DEFAULT 15.00,
  "gstPct" numeric(5,2) DEFAULT 3.00,
  "marginPerGram" numeric(10,2) DEFAULT 50.00,
  "landedCostPerGram" numeric(12,4),
  "isLive" boolean DEFAULT true,
  "updatedById" varchar(191) NOT NULL,
  "createdAt" timestamp without time zone NOT NULL,
  "updatedAt" timestamp without time zone NOT NULL
);

CREATE TABLE IF NOT EXISTS "opening_stock" (
  "id" varchar(191) PRIMARY KEY NOT NULL,
  "metalId" varchar(191) NOT NULL,
  "purityId" varchar(191) NOT NULL,
  "weightGrams" numeric(14,4) NOT NULL,
  "notes" text,
  "effectiveDate" timestamp without time zone NOT NULL,
  "createdById" varchar(191) NOT NULL,
  "createdAt" timestamp without time zone NOT NULL
);

CREATE TABLE IF NOT EXISTS "party_settlements" (
  "id" varchar(191) PRIMARY KEY NOT NULL,
  "settlementNumber" varchar(100) NOT NULL,
  "counterpartyId" varchar(191) NOT NULL,
  "date" timestamp without time zone NOT NULL,
  "metalId" varchar(191) NOT NULL,
  "purityId" varchar(191) NOT NULL,
  "metalSettledGrams" numeric(12,4) NOT NULL,
  "metalDirection" "enum_party_settlements_metaldirection" NOT NULL,
  "cashSettledAmount" numeric(14,2) NOT NULL,
  "cashDirection" "enum_party_settlements_cashdirection" NOT NULL,
  "paymentMode" "enum_party_settlements_paymentmode" NOT NULL DEFAULT 'CASH',
  "referenceNumber" varchar(100),
  "preMetalBalanceGrams" numeric(12,4) NOT NULL,
  "postMetalBalanceGrams" numeric(12,4) NOT NULL,
  "preCashBalance" numeric(14,2) NOT NULL,
  "postCashBalance" numeric(14,2) NOT NULL,
  "linkedPaymentId" varchar(191),
  "linkedStockMovementId" varchar(191),
  "status" "enum_party_settlements_status" NOT NULL DEFAULT 'POSTED',
  "notes" text,
  "createdById" varchar(191) NOT NULL,
  "createdAt" timestamp without time zone NOT NULL,
  "updatedAt" timestamp without time zone NOT NULL
);

CREATE TABLE IF NOT EXISTS "payment" (
  "id" varchar(191) PRIMARY KEY NOT NULL,
  "payment_number" varchar(32) NOT NULL,
  "type" "enum_payment_type" NOT NULL,
  "counterparty_id" varchar(191) NOT NULL,
  "party_name" varchar(255) NOT NULL,
  "date" timestamp without time zone NOT NULL,
  "amount" numeric(14,2) NOT NULL,
  "payment_mode" "enum_payment_payment_mode" NOT NULL DEFAULT 'CASH',
  "reference_number" varchar(128),
  "linked_purchase_id" varchar(191),
  "linked_sale_id" varchar(191),
  "cash_denominations" text,
  "status" "enum_payment_status" NOT NULL DEFAULT 'POSTED',
  "cancel_reason" varchar(255),
  "cancelled_at" timestamp without time zone,
  "cancelled_by_id" varchar(191),
  "notes" text,
  "created_by_id" varchar(191) NOT NULL,
  "created_at" timestamp without time zone NOT NULL,
  "updated_at" timestamp without time zone NOT NULL
);

CREATE TABLE IF NOT EXISTS "purchase" (
  "id" varchar(191) PRIMARY KEY NOT NULL,
  "invoiceNumber" varchar(100) NOT NULL,
  "date" timestamp without time zone NOT NULL,
  "counterpartyId" varchar(191),
  "supplierName" varchar(191) NOT NULL,
  "supplierContact" varchar(100),
  "metalId" varchar(191) NOT NULL,
  "purityId" varchar(191) NOT NULL,
  "weightGrams" numeric(14,4) NOT NULL,
  "ratePerGram" numeric(12,4) NOT NULL,
  "totalAmount" numeric(16,2) NOT NULL,
  "paymentMode" "enum_purchase_paymentmode" DEFAULT 'CASH',
  "notes" text,
  "status" "enum_purchase_status" DEFAULT 'DRAFT',
  "cancelReason" varchar(255),
  "cancelledAt" timestamp without time zone,
  "rateType" "enum_purchase_ratetype" DEFAULT 'FIXED',
  "rateStatus" "enum_purchase_ratestatus" DEFAULT 'FIXED',
  "fixedAt" timestamp without time zone,
  "fixedById" varchar(191),
  "provisionalRate" numeric(12,4),
  "fixingNotes" text,
  "createdById" varchar(191) NOT NULL,
  "createdAt" timestamp without time zone NOT NULL,
  "updatedAt" timestamp without time zone NOT NULL,
  "pendingInvoice" boolean NOT NULL DEFAULT false
);

CREATE TABLE IF NOT EXISTS "purity" (
  "id" varchar(191) PRIMARY KEY NOT NULL,
  "metalId" varchar(191) NOT NULL,
  "label" varchar(100) NOT NULL,
  "fineness" numeric(6,4) NOT NULL,
  "displayInfo" varchar(100),
  "isActive" boolean DEFAULT true,
  "sortOrder" integer DEFAULT 0,
  "createdAt" timestamp without time zone NOT NULL,
  "updatedAt" timestamp without time zone NOT NULL
);

CREATE TABLE IF NOT EXISTS "rate_block" (
  "id" varchar(191) PRIMARY KEY NOT NULL,
  "blockNumber" varchar(100) NOT NULL,
  "counterpartyId" varchar(191) NOT NULL,
  "metalId" varchar(191) NOT NULL,
  "purityId" varchar(191) NOT NULL,
  "blockedWeightGrams" numeric(14,4) NOT NULL,
  "blockedRatePerGram" numeric(12,4) NOT NULL,
  "totalBlockedAmount" numeric(16,2) NOT NULL,
  "advanceAmount" numeric(16,2) DEFAULT 0.00,
  "validUntil" timestamp without time zone NOT NULL,
  "status" "enum_rate_block_status" DEFAULT 'ACTIVE',
  "fulfilledSaleId" varchar(191),
  "notes" text,
  "createdById" varchar(191) NOT NULL,
  "createdAt" timestamp without time zone NOT NULL,
  "updatedAt" timestamp without time zone NOT NULL
);

CREATE TABLE IF NOT EXISTS "refine_entry" (
  "id" varchar(191) PRIMARY KEY NOT NULL,
  "voucherNumber" varchar(100) NOT NULL,
  "date" timestamp without time zone NOT NULL,
  "metalId" varchar(191) NOT NULL,
  "counterpartyId" varchar(191),
  "partyName" varchar(191) NOT NULL,
  "contactNumber" varchar(50),
  "itemCode" varchar(100),
  "itemName" varchar(191),
  "outWeight" numeric(14,4) NOT NULL,
  "outFine" numeric(14,4) NOT NULL,
  "touch" numeric(12,4) NOT NULL,
  "inFine" numeric(14,4) NOT NULL,
  "actualTouch" numeric(12,4),
  "actualFine" numeric(14,4),
  "loss" numeric(14,4),
  "createdById" varchar(191) NOT NULL,
  "createdAt" timestamp without time zone NOT NULL,
  "updatedAt" timestamp without time zone NOT NULL
);

CREATE TABLE IF NOT EXISTS "sale" (
  "id" varchar(191) PRIMARY KEY NOT NULL,
  "invoiceNumber" varchar(100) NOT NULL,
  "date" timestamp without time zone NOT NULL,
  "counterpartyId" varchar(191),
  "buyerName" varchar(191) NOT NULL,
  "buyerContact" varchar(100),
  "metalId" varchar(191) NOT NULL,
  "purityId" varchar(191) NOT NULL,
  "weightGrams" numeric(14,4) NOT NULL,
  "ratePerGram" numeric(12,4) NOT NULL,
  "totalAmount" numeric(16,2) NOT NULL,
  "paymentMode" "enum_sale_paymentmode" DEFAULT 'CASH',
  "notes" text,
  "status" "enum_sale_status" DEFAULT 'DRAFT',
  "cancelReason" varchar(255),
  "cancelledAt" timestamp without time zone,
  "rateType" "enum_sale_ratetype" DEFAULT 'FIXED',
  "rateStatus" "enum_sale_ratestatus" DEFAULT 'FIXED',
  "fixedAt" timestamp without time zone,
  "fixedById" varchar(191),
  "provisionalRate" numeric(12,4),
  "fixingNotes" text,
  "createdById" varchar(191) NOT NULL,
  "createdAt" timestamp without time zone NOT NULL,
  "updatedAt" timestamp without time zone NOT NULL,
  "pendingInvoice" boolean NOT NULL DEFAULT false,
  "makingCharge" numeric(16,2)
);

CREATE TABLE IF NOT EXISTS "sale_item" (
  "id" varchar(191) PRIMARY KEY NOT NULL,
  "saleId" varchar(191) NOT NULL,
  "lineNumber" integer NOT NULL,
  "itemCode" varchar(100),
  "itemName" varchar(191),
  "metalId" varchar(191) NOT NULL,
  "purityId" varchar(191) NOT NULL,
  "weightGrams" numeric(14,4) NOT NULL,
  "ratePerGram" numeric(12,4) NOT NULL,
  "totalAmount" numeric(16,2) NOT NULL,
  "makingCharge" numeric(16,2),
  "bookingRatePerGram" numeric(12,4),
  "createdAt" timestamp without time zone NOT NULL,
  "updatedAt" timestamp without time zone NOT NULL
);

CREATE TABLE IF NOT EXISTS "session" (
  "id" varchar(191) PRIMARY KEY NOT NULL,
  "expiresAt" timestamp without time zone NOT NULL,
  "token" varchar(191) NOT NULL,
  "ipAddress" varchar(100),
  "userAgent" text,
  "userId" varchar(191) NOT NULL,
  "createdAt" timestamp without time zone NOT NULL,
  "updatedAt" timestamp without time zone NOT NULL
);

CREATE TABLE IF NOT EXISTS "stock_adjustment" (
  "id" varchar(191) PRIMARY KEY NOT NULL,
  "date" timestamp without time zone NOT NULL,
  "metalId" varchar(191) NOT NULL,
  "purityId" varchar(191) NOT NULL,
  "direction" "enum_stock_adjustment_direction" NOT NULL,
  "weightGrams" numeric(14,4) NOT NULL,
  "reason" varchar(255) NOT NULL,
  "notes" text,
  "status" "enum_stock_adjustment_status" DEFAULT 'POSTED',
  "cancelReason" varchar(255),
  "cancelledAt" timestamp without time zone,
  "createdById" varchar(191) NOT NULL,
  "createdAt" timestamp without time zone NOT NULL,
  "updatedAt" timestamp without time zone NOT NULL
);

CREATE TABLE IF NOT EXISTS "stock_movement" (
  "id" varchar(191) PRIMARY KEY NOT NULL,
  "metalId" varchar(191) NOT NULL,
  "purityId" varchar(191) NOT NULL,
  "movementType" "enum_stock_movement_movementtype" NOT NULL,
  "weightGrams" numeric(14,4) NOT NULL,
  "purchaseId" varchar(191),
  "saleId" varchar(191),
  "adjustmentId" varchar(191),
  "openingStockId" varchar(191),
  "createdById" varchar(191) NOT NULL,
  "reference" varchar(255),
  "createdAt" timestamp without time zone NOT NULL,
  "exchangeId" varchar(191)
);

CREATE TABLE IF NOT EXISTS "user" (
  "id" varchar(191) PRIMARY KEY NOT NULL,
  "name" varchar(191) NOT NULL,
  "email" varchar(191) NOT NULL,
  "emailVerified" boolean DEFAULT false,
  "image" varchar(500),
  "role" "enum_user_role" DEFAULT 'STAFF',
  "phone" varchar(50),
  "isActive" boolean DEFAULT true,
  "createdAt" timestamp without time zone NOT NULL,
  "updatedAt" timestamp without time zone NOT NULL
);

CREATE TABLE IF NOT EXISTS "verification" (
  "id" varchar(191) PRIMARY KEY NOT NULL,
  "identifier" varchar(191) NOT NULL,
  "value" text NOT NULL,
  "expiresAt" timestamp without time zone NOT NULL,
  "createdAt" timestamp without time zone NOT NULL,
  "updatedAt" timestamp without time zone NOT NULL
);

CREATE INDEX IF NOT EXISTS "account_userId" ON "account" ("userId");
CREATE INDEX IF NOT EXISTS "audit_log_audit_log_actor_id" ON "audit_log" ("actorId");
CREATE INDEX IF NOT EXISTS "audit_log_audit_log_created_at" ON "audit_log" ("createdAt");
CREATE INDEX IF NOT EXISTS "audit_log_audit_log_entity_type_entity_id" ON "audit_log" ("entityType", "entityId");
CREATE INDEX IF NOT EXISTS "cash_closing_cash_closing_closing_date" ON "cash_closing" ("closingDate");
CREATE INDEX IF NOT EXISTS "cash_closing_cash_closing_status" ON "cash_closing" ("status");
CREATE INDEX IF NOT EXISTS "cash_closing_closedById" ON "cash_closing" ("closedById");
CREATE INDEX IF NOT EXISTS "counterparty_counterparty_is_active" ON "counterparty" ("isActive");
CREATE INDEX IF NOT EXISTS "counterparty_counterparty_party_kind" ON "counterparty" ("partyKind");
CREATE UNIQUE INDEX IF NOT EXISTS "counterparty_counterparty_serial_number" ON "counterparty" ("serialNumber");
CREATE INDEX IF NOT EXISTS "counterparty_counterparty_type" ON "counterparty" ("type");
CREATE UNIQUE INDEX IF NOT EXISTS "counterparty_serialNumber" ON "counterparty" ("serialNumber");
CREATE UNIQUE INDEX IF NOT EXISTS "counterparty_serialNumber_2" ON "counterparty" ("serialNumber");
CREATE INDEX IF NOT EXISTS "exchange_entry_exchange_entry_metal" ON "exchange_entry" ("metalId");
CREATE INDEX IF NOT EXISTS "exchange_entry_exchange_entry_party" ON "exchange_entry" ("counterpartyId");
CREATE INDEX IF NOT EXISTS "exchange_entry_exchange_entry_status" ON "exchange_entry" ("status");
CREATE UNIQUE INDEX IF NOT EXISTS "exchange_entry_exchange_entry_voucher" ON "exchange_entry" ("voucherNumber");
CREATE UNIQUE INDEX IF NOT EXISTS "exchange_item_exchange_item_line" ON "exchange_item" ("exchangeId", "lineNumber");
CREATE UNIQUE INDEX IF NOT EXISTS "metal_code" ON "metal" ("code");
CREATE UNIQUE INDEX IF NOT EXISTS "metal_code_2" ON "metal" ("code");
CREATE UNIQUE INDEX IF NOT EXISTS "metal_name" ON "metal" ("name");
CREATE UNIQUE INDEX IF NOT EXISTS "metal_name_2" ON "metal" ("name");
CREATE UNIQUE INDEX IF NOT EXISTS "metal_type" ON "metal" ("type");
CREATE UNIQUE INDEX IF NOT EXISTS "metal_type_2" ON "metal" ("type");
CREATE INDEX IF NOT EXISTS "metal_denomination_metal_denomination_is_active" ON "metal_denomination" ("isActive");
CREATE INDEX IF NOT EXISTS "metal_denomination_metal_denomination_metal_id_purity_id" ON "metal_denomination" ("metalId", "purityId");
CREATE INDEX IF NOT EXISTS "metal_denomination_metal_denomination_type" ON "metal_denomination" ("type");
CREATE INDEX IF NOT EXISTS "metal_denomination_purityId" ON "metal_denomination" ("purityId");
CREATE INDEX IF NOT EXISTS "metal_rate_metal_rate_is_live" ON "metal_rate" ("isLive");
CREATE UNIQUE INDEX IF NOT EXISTS "metal_rate_metal_rate_metal_id_purity_id" ON "metal_rate" ("metalId", "purityId");
CREATE INDEX IF NOT EXISTS "metal_rate_purityId" ON "metal_rate" ("purityId");
CREATE INDEX IF NOT EXISTS "metal_rate_updatedById" ON "metal_rate" ("updatedById");
CREATE INDEX IF NOT EXISTS "opening_stock_createdById" ON "opening_stock" ("createdById");
CREATE UNIQUE INDEX IF NOT EXISTS "opening_stock_opening_stock_metal_id_purity_id" ON "opening_stock" ("metalId", "purityId");
CREATE INDEX IF NOT EXISTS "opening_stock_purityId" ON "opening_stock" ("purityId");
CREATE INDEX IF NOT EXISTS "party_settlements_createdById" ON "party_settlements" ("createdById");
CREATE INDEX IF NOT EXISTS "party_settlements_linkedPaymentId" ON "party_settlements" ("linkedPaymentId");
CREATE INDEX IF NOT EXISTS "party_settlements_linkedStockMovementId" ON "party_settlements" ("linkedStockMovementId");
CREATE INDEX IF NOT EXISTS "party_settlements_metalId" ON "party_settlements" ("metalId");
CREATE INDEX IF NOT EXISTS "party_settlements_party_settlements_counterparty_id" ON "party_settlements" ("counterpartyId");
CREATE INDEX IF NOT EXISTS "party_settlements_party_settlements_date" ON "party_settlements" ("date");
CREATE UNIQUE INDEX IF NOT EXISTS "party_settlements_party_settlements_settlement_number" ON "party_settlements" ("settlementNumber");
CREATE INDEX IF NOT EXISTS "party_settlements_party_settlements_status" ON "party_settlements" ("status");
CREATE INDEX IF NOT EXISTS "party_settlements_purityId" ON "party_settlements" ("purityId");
CREATE UNIQUE INDEX IF NOT EXISTS "party_settlements_settlementNumber" ON "party_settlements" ("settlementNumber");
CREATE UNIQUE INDEX IF NOT EXISTS "party_settlements_settlementNumber_10" ON "party_settlements" ("settlementNumber");
CREATE UNIQUE INDEX IF NOT EXISTS "party_settlements_settlementNumber_11" ON "party_settlements" ("settlementNumber");
CREATE UNIQUE INDEX IF NOT EXISTS "party_settlements_settlementNumber_12" ON "party_settlements" ("settlementNumber");
CREATE UNIQUE INDEX IF NOT EXISTS "party_settlements_settlementNumber_13" ON "party_settlements" ("settlementNumber");
CREATE UNIQUE INDEX IF NOT EXISTS "party_settlements_settlementNumber_14" ON "party_settlements" ("settlementNumber");
CREATE UNIQUE INDEX IF NOT EXISTS "party_settlements_settlementNumber_15" ON "party_settlements" ("settlementNumber");
CREATE UNIQUE INDEX IF NOT EXISTS "party_settlements_settlementNumber_16" ON "party_settlements" ("settlementNumber");
CREATE UNIQUE INDEX IF NOT EXISTS "party_settlements_settlementNumber_17" ON "party_settlements" ("settlementNumber");
CREATE UNIQUE INDEX IF NOT EXISTS "party_settlements_settlementNumber_18" ON "party_settlements" ("settlementNumber");
CREATE UNIQUE INDEX IF NOT EXISTS "party_settlements_settlementNumber_19" ON "party_settlements" ("settlementNumber");
CREATE UNIQUE INDEX IF NOT EXISTS "party_settlements_settlementNumber_2" ON "party_settlements" ("settlementNumber");
CREATE UNIQUE INDEX IF NOT EXISTS "party_settlements_settlementNumber_20" ON "party_settlements" ("settlementNumber");
CREATE UNIQUE INDEX IF NOT EXISTS "party_settlements_settlementNumber_21" ON "party_settlements" ("settlementNumber");
CREATE UNIQUE INDEX IF NOT EXISTS "party_settlements_settlementNumber_22" ON "party_settlements" ("settlementNumber");
CREATE UNIQUE INDEX IF NOT EXISTS "party_settlements_settlementNumber_23" ON "party_settlements" ("settlementNumber");
CREATE UNIQUE INDEX IF NOT EXISTS "party_settlements_settlementNumber_24" ON "party_settlements" ("settlementNumber");
CREATE UNIQUE INDEX IF NOT EXISTS "party_settlements_settlementNumber_25" ON "party_settlements" ("settlementNumber");
CREATE UNIQUE INDEX IF NOT EXISTS "party_settlements_settlementNumber_26" ON "party_settlements" ("settlementNumber");
CREATE UNIQUE INDEX IF NOT EXISTS "party_settlements_settlementNumber_27" ON "party_settlements" ("settlementNumber");
CREATE UNIQUE INDEX IF NOT EXISTS "party_settlements_settlementNumber_3" ON "party_settlements" ("settlementNumber");
CREATE UNIQUE INDEX IF NOT EXISTS "party_settlements_settlementNumber_4" ON "party_settlements" ("settlementNumber");
CREATE UNIQUE INDEX IF NOT EXISTS "party_settlements_settlementNumber_5" ON "party_settlements" ("settlementNumber");
CREATE UNIQUE INDEX IF NOT EXISTS "party_settlements_settlementNumber_6" ON "party_settlements" ("settlementNumber");
CREATE UNIQUE INDEX IF NOT EXISTS "party_settlements_settlementNumber_7" ON "party_settlements" ("settlementNumber");
CREATE UNIQUE INDEX IF NOT EXISTS "party_settlements_settlementNumber_8" ON "party_settlements" ("settlementNumber");
CREATE UNIQUE INDEX IF NOT EXISTS "party_settlements_settlementNumber_9" ON "party_settlements" ("settlementNumber");
CREATE INDEX IF NOT EXISTS "payment_cancelled_by_id" ON "payment" ("cancelled_by_id");
CREATE INDEX IF NOT EXISTS "payment_created_by_id" ON "payment" ("created_by_id");
CREATE INDEX IF NOT EXISTS "payment_payment_counterparty_id" ON "payment" ("counterparty_id");
CREATE INDEX IF NOT EXISTS "payment_payment_date" ON "payment" ("date");
CREATE INDEX IF NOT EXISTS "payment_payment_linked_purchase_id" ON "payment" ("linked_purchase_id");
CREATE INDEX IF NOT EXISTS "payment_payment_linked_sale_id" ON "payment" ("linked_sale_id");
CREATE UNIQUE INDEX IF NOT EXISTS "payment_payment_number" ON "payment" ("payment_number");
CREATE UNIQUE INDEX IF NOT EXISTS "payment_payment_number_2" ON "payment" ("payment_number");
CREATE UNIQUE INDEX IF NOT EXISTS "payment_payment_payment_number" ON "payment" ("payment_number");
CREATE INDEX IF NOT EXISTS "payment_payment_status" ON "payment" ("status");
CREATE INDEX IF NOT EXISTS "payment_payment_type" ON "payment" ("type");
CREATE INDEX IF NOT EXISTS "purchase_createdById" ON "purchase" ("createdById");
CREATE INDEX IF NOT EXISTS "purchase_fixedById" ON "purchase" ("fixedById");
CREATE UNIQUE INDEX IF NOT EXISTS "purchase_invoiceNumber" ON "purchase" ("invoiceNumber");
CREATE UNIQUE INDEX IF NOT EXISTS "purchase_invoiceNumber_2" ON "purchase" ("invoiceNumber");
CREATE INDEX IF NOT EXISTS "purchase_purchase_counterparty_id" ON "purchase" ("counterpartyId");
CREATE INDEX IF NOT EXISTS "purchase_purchase_date" ON "purchase" ("date");
CREATE INDEX IF NOT EXISTS "purchase_purchase_metal_id_purity_id" ON "purchase" ("metalId", "purityId");
CREATE INDEX IF NOT EXISTS "purchase_purchase_rate_status" ON "purchase" ("rateStatus");
CREATE INDEX IF NOT EXISTS "purchase_purchase_status" ON "purchase" ("status");
CREATE INDEX IF NOT EXISTS "purchase_purityId" ON "purchase" ("purityId");
CREATE INDEX IF NOT EXISTS "purity_purity_metal_id" ON "purity" ("metalId");
CREATE UNIQUE INDEX IF NOT EXISTS "purity_purity_metal_id_label" ON "purity" ("metalId", "label");
CREATE UNIQUE INDEX IF NOT EXISTS "rate_block_blockNumber" ON "rate_block" ("blockNumber");
CREATE UNIQUE INDEX IF NOT EXISTS "rate_block_blockNumber_2" ON "rate_block" ("blockNumber");
CREATE INDEX IF NOT EXISTS "rate_block_createdById" ON "rate_block" ("createdById");
CREATE INDEX IF NOT EXISTS "rate_block_fulfilledSaleId" ON "rate_block" ("fulfilledSaleId");
CREATE INDEX IF NOT EXISTS "rate_block_metalId" ON "rate_block" ("metalId");
CREATE INDEX IF NOT EXISTS "rate_block_purityId" ON "rate_block" ("purityId");
CREATE INDEX IF NOT EXISTS "rate_block_rate_block_counterparty_id" ON "rate_block" ("counterpartyId");
CREATE INDEX IF NOT EXISTS "rate_block_rate_block_status" ON "rate_block" ("status");
CREATE INDEX IF NOT EXISTS "rate_block_rate_block_valid_until" ON "rate_block" ("validUntil");
CREATE INDEX IF NOT EXISTS "refine_entry_refine_entry_date" ON "refine_entry" ("date");
CREATE INDEX IF NOT EXISTS "refine_entry_refine_entry_metal" ON "refine_entry" ("metalId");
CREATE INDEX IF NOT EXISTS "refine_entry_refine_entry_party" ON "refine_entry" ("counterpartyId");
CREATE UNIQUE INDEX IF NOT EXISTS "refine_entry_refine_entry_voucher" ON "refine_entry" ("voucherNumber");
CREATE INDEX IF NOT EXISTS "sale_createdById" ON "sale" ("createdById");
CREATE INDEX IF NOT EXISTS "sale_fixedById" ON "sale" ("fixedById");
CREATE UNIQUE INDEX IF NOT EXISTS "sale_invoiceNumber" ON "sale" ("invoiceNumber");
CREATE UNIQUE INDEX IF NOT EXISTS "sale_invoiceNumber_2" ON "sale" ("invoiceNumber");
CREATE INDEX IF NOT EXISTS "sale_purityId" ON "sale" ("purityId");
CREATE INDEX IF NOT EXISTS "sale_sale_counterparty_id" ON "sale" ("counterpartyId");
CREATE INDEX IF NOT EXISTS "sale_sale_date" ON "sale" ("date");
CREATE INDEX IF NOT EXISTS "sale_sale_metal_id_purity_id" ON "sale" ("metalId", "purityId");
CREATE INDEX IF NOT EXISTS "sale_sale_rate_status" ON "sale" ("rateStatus");
CREATE INDEX IF NOT EXISTS "sale_sale_status" ON "sale" ("status");
CREATE INDEX IF NOT EXISTS "sale_item_sale_item_metal_purity" ON "sale_item" ("metalId", "purityId");
CREATE UNIQUE INDEX IF NOT EXISTS "sale_item_sale_item_sale_line" ON "sale_item" ("saleId", "lineNumber");
CREATE UNIQUE INDEX IF NOT EXISTS "session_token" ON "session" ("token");
CREATE UNIQUE INDEX IF NOT EXISTS "session_token_2" ON "session" ("token");
CREATE INDEX IF NOT EXISTS "session_userId" ON "session" ("userId");
CREATE INDEX IF NOT EXISTS "stock_adjustment_createdById" ON "stock_adjustment" ("createdById");
CREATE INDEX IF NOT EXISTS "stock_adjustment_purityId" ON "stock_adjustment" ("purityId");
CREATE INDEX IF NOT EXISTS "stock_adjustment_stock_adjustment_date" ON "stock_adjustment" ("date");
CREATE INDEX IF NOT EXISTS "stock_adjustment_stock_adjustment_metal_id_purity_id" ON "stock_adjustment" ("metalId", "purityId");
CREATE INDEX IF NOT EXISTS "stock_adjustment_stock_adjustment_status" ON "stock_adjustment" ("status");
CREATE INDEX IF NOT EXISTS "stock_movement_createdById" ON "stock_movement" ("createdById");
CREATE UNIQUE INDEX IF NOT EXISTS "stock_movement_openingStockId" ON "stock_movement" ("openingStockId");
CREATE INDEX IF NOT EXISTS "stock_movement_purityId" ON "stock_movement" ("purityId");
CREATE INDEX IF NOT EXISTS "stock_movement_stock_movement_adjustment_id" ON "stock_movement" ("adjustmentId");
CREATE INDEX IF NOT EXISTS "stock_movement_stock_movement_created_at" ON "stock_movement" ("createdAt");
CREATE INDEX IF NOT EXISTS "stock_movement_stock_movement_exchange" ON "stock_movement" ("exchangeId");
CREATE INDEX IF NOT EXISTS "stock_movement_stock_movement_metal_id_purity_id" ON "stock_movement" ("metalId", "purityId");
CREATE INDEX IF NOT EXISTS "stock_movement_stock_movement_movement_type" ON "stock_movement" ("movementType");
CREATE INDEX IF NOT EXISTS "stock_movement_stock_movement_purchase_id" ON "stock_movement" ("purchaseId");
CREATE INDEX IF NOT EXISTS "stock_movement_stock_movement_sale_id" ON "stock_movement" ("saleId");
CREATE UNIQUE INDEX IF NOT EXISTS "user_email" ON "user" ("email");
CREATE UNIQUE INDEX IF NOT EXISTS "user_email_2" ON "user" ("email");
CREATE UNIQUE INDEX IF NOT EXISTS "user_phone" ON "user" ("phone");
CREATE UNIQUE INDEX IF NOT EXISTS "user_phone_2" ON "user" ("phone");

DO $$ BEGIN
  ALTER TABLE "account" ADD CONSTRAINT "account_ibfk_1" FOREIGN KEY ("userId") REFERENCES "user" ("id") ON UPDATE CASCADE ON DELETE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
DO $$ BEGIN
  ALTER TABLE "audit_log" ADD CONSTRAINT "audit_log_ibfk_1" FOREIGN KEY ("actorId") REFERENCES "user" ("id") ON UPDATE CASCADE ON DELETE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
DO $$ BEGIN
  ALTER TABLE "cash_closing" ADD CONSTRAINT "cash_closing_ibfk_1" FOREIGN KEY ("closedById") REFERENCES "user" ("id") ON UPDATE CASCADE ON DELETE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
DO $$ BEGIN
  ALTER TABLE "exchange_item" ADD CONSTRAINT "exchange_item_entry_fk" FOREIGN KEY ("exchangeId") REFERENCES "exchange_entry" ("id") ON UPDATE RESTRICT ON DELETE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
DO $$ BEGIN
  ALTER TABLE "metal_denomination" ADD CONSTRAINT "metal_denomination_ibfk_3" FOREIGN KEY ("metalId") REFERENCES "metal" ("id") ON UPDATE CASCADE ON DELETE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
DO $$ BEGIN
  ALTER TABLE "metal_denomination" ADD CONSTRAINT "metal_denomination_ibfk_4" FOREIGN KEY ("purityId") REFERENCES "purity" ("id") ON UPDATE CASCADE ON DELETE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
DO $$ BEGIN
  ALTER TABLE "metal_rate" ADD CONSTRAINT "metal_rate_ibfk_4" FOREIGN KEY ("metalId") REFERENCES "metal" ("id") ON UPDATE CASCADE ON DELETE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
DO $$ BEGIN
  ALTER TABLE "metal_rate" ADD CONSTRAINT "metal_rate_ibfk_5" FOREIGN KEY ("purityId") REFERENCES "purity" ("id") ON UPDATE CASCADE ON DELETE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
DO $$ BEGIN
  ALTER TABLE "metal_rate" ADD CONSTRAINT "metal_rate_ibfk_6" FOREIGN KEY ("updatedById") REFERENCES "user" ("id") ON UPDATE CASCADE ON DELETE NO ACTION;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
DO $$ BEGIN
  ALTER TABLE "opening_stock" ADD CONSTRAINT "opening_stock_ibfk_4" FOREIGN KEY ("metalId") REFERENCES "metal" ("id") ON UPDATE CASCADE ON DELETE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
DO $$ BEGIN
  ALTER TABLE "opening_stock" ADD CONSTRAINT "opening_stock_ibfk_5" FOREIGN KEY ("purityId") REFERENCES "purity" ("id") ON UPDATE CASCADE ON DELETE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
DO $$ BEGIN
  ALTER TABLE "opening_stock" ADD CONSTRAINT "opening_stock_ibfk_6" FOREIGN KEY ("createdById") REFERENCES "user" ("id") ON UPDATE CASCADE ON DELETE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
DO $$ BEGIN
  ALTER TABLE "party_settlements" ADD CONSTRAINT "party_settlements_ibfk_149" FOREIGN KEY ("counterpartyId") REFERENCES "counterparty" ("id") ON UPDATE CASCADE ON DELETE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
DO $$ BEGIN
  ALTER TABLE "party_settlements" ADD CONSTRAINT "party_settlements_ibfk_150" FOREIGN KEY ("metalId") REFERENCES "metal" ("id") ON UPDATE CASCADE ON DELETE NO ACTION;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
DO $$ BEGIN
  ALTER TABLE "party_settlements" ADD CONSTRAINT "party_settlements_ibfk_151" FOREIGN KEY ("purityId") REFERENCES "purity" ("id") ON UPDATE CASCADE ON DELETE NO ACTION;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
DO $$ BEGIN
  ALTER TABLE "party_settlements" ADD CONSTRAINT "party_settlements_ibfk_152" FOREIGN KEY ("linkedPaymentId") REFERENCES "payment" ("id") ON UPDATE CASCADE ON DELETE SET NULL;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
DO $$ BEGIN
  ALTER TABLE "party_settlements" ADD CONSTRAINT "party_settlements_ibfk_153" FOREIGN KEY ("linkedStockMovementId") REFERENCES "stock_movement" ("id") ON UPDATE CASCADE ON DELETE SET NULL;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
DO $$ BEGIN
  ALTER TABLE "party_settlements" ADD CONSTRAINT "party_settlements_ibfk_154" FOREIGN KEY ("createdById") REFERENCES "user" ("id") ON UPDATE CASCADE ON DELETE NO ACTION;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
DO $$ BEGIN
  ALTER TABLE "payment" ADD CONSTRAINT "payment_ibfk_10" FOREIGN KEY ("created_by_id") REFERENCES "user" ("id") ON UPDATE CASCADE ON DELETE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
DO $$ BEGIN
  ALTER TABLE "payment" ADD CONSTRAINT "payment_ibfk_6" FOREIGN KEY ("counterparty_id") REFERENCES "counterparty" ("id") ON UPDATE CASCADE ON DELETE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
DO $$ BEGIN
  ALTER TABLE "payment" ADD CONSTRAINT "payment_ibfk_7" FOREIGN KEY ("linked_purchase_id") REFERENCES "purchase" ("id") ON UPDATE CASCADE ON DELETE SET NULL;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
DO $$ BEGIN
  ALTER TABLE "payment" ADD CONSTRAINT "payment_ibfk_8" FOREIGN KEY ("linked_sale_id") REFERENCES "sale" ("id") ON UPDATE CASCADE ON DELETE SET NULL;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
DO $$ BEGIN
  ALTER TABLE "payment" ADD CONSTRAINT "payment_ibfk_9" FOREIGN KEY ("cancelled_by_id") REFERENCES "user" ("id") ON UPDATE RESTRICT ON DELETE RESTRICT;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
DO $$ BEGIN
  ALTER TABLE "purchase" ADD CONSTRAINT "purchase_ibfk_10" FOREIGN KEY ("createdById") REFERENCES "user" ("id") ON UPDATE CASCADE ON DELETE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
DO $$ BEGIN
  ALTER TABLE "purchase" ADD CONSTRAINT "purchase_ibfk_6" FOREIGN KEY ("counterpartyId") REFERENCES "counterparty" ("id") ON UPDATE CASCADE ON DELETE SET NULL;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
DO $$ BEGIN
  ALTER TABLE "purchase" ADD CONSTRAINT "purchase_ibfk_7" FOREIGN KEY ("metalId") REFERENCES "metal" ("id") ON UPDATE CASCADE ON DELETE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
DO $$ BEGIN
  ALTER TABLE "purchase" ADD CONSTRAINT "purchase_ibfk_8" FOREIGN KEY ("purityId") REFERENCES "purity" ("id") ON UPDATE CASCADE ON DELETE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
DO $$ BEGIN
  ALTER TABLE "purchase" ADD CONSTRAINT "purchase_ibfk_9" FOREIGN KEY ("fixedById") REFERENCES "user" ("id") ON UPDATE CASCADE ON DELETE SET NULL;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
DO $$ BEGIN
  ALTER TABLE "purity" ADD CONSTRAINT "purity_ibfk_1" FOREIGN KEY ("metalId") REFERENCES "metal" ("id") ON UPDATE CASCADE ON DELETE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
DO $$ BEGIN
  ALTER TABLE "rate_block" ADD CONSTRAINT "rate_block_ibfk_10" FOREIGN KEY ("createdById") REFERENCES "user" ("id") ON UPDATE CASCADE ON DELETE NO ACTION;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
DO $$ BEGIN
  ALTER TABLE "rate_block" ADD CONSTRAINT "rate_block_ibfk_6" FOREIGN KEY ("counterpartyId") REFERENCES "counterparty" ("id") ON UPDATE CASCADE ON DELETE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
DO $$ BEGIN
  ALTER TABLE "rate_block" ADD CONSTRAINT "rate_block_ibfk_7" FOREIGN KEY ("metalId") REFERENCES "metal" ("id") ON UPDATE CASCADE ON DELETE NO ACTION;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
DO $$ BEGIN
  ALTER TABLE "rate_block" ADD CONSTRAINT "rate_block_ibfk_8" FOREIGN KEY ("purityId") REFERENCES "purity" ("id") ON UPDATE CASCADE ON DELETE NO ACTION;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
DO $$ BEGIN
  ALTER TABLE "rate_block" ADD CONSTRAINT "rate_block_ibfk_9" FOREIGN KEY ("fulfilledSaleId") REFERENCES "sale" ("id") ON UPDATE CASCADE ON DELETE SET NULL;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
DO $$ BEGIN
  ALTER TABLE "sale" ADD CONSTRAINT "sale_ibfk_10" FOREIGN KEY ("createdById") REFERENCES "user" ("id") ON UPDATE CASCADE ON DELETE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
DO $$ BEGIN
  ALTER TABLE "sale" ADD CONSTRAINT "sale_ibfk_6" FOREIGN KEY ("counterpartyId") REFERENCES "counterparty" ("id") ON UPDATE CASCADE ON DELETE SET NULL;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
DO $$ BEGIN
  ALTER TABLE "sale" ADD CONSTRAINT "sale_ibfk_7" FOREIGN KEY ("metalId") REFERENCES "metal" ("id") ON UPDATE CASCADE ON DELETE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
DO $$ BEGIN
  ALTER TABLE "sale" ADD CONSTRAINT "sale_ibfk_8" FOREIGN KEY ("purityId") REFERENCES "purity" ("id") ON UPDATE CASCADE ON DELETE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
DO $$ BEGIN
  ALTER TABLE "sale" ADD CONSTRAINT "sale_ibfk_9" FOREIGN KEY ("fixedById") REFERENCES "user" ("id") ON UPDATE CASCADE ON DELETE SET NULL;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
DO $$ BEGIN
  ALTER TABLE "sale_item" ADD CONSTRAINT "sale_item_sale_fk" FOREIGN KEY ("saleId") REFERENCES "sale" ("id") ON UPDATE RESTRICT ON DELETE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
DO $$ BEGIN
  ALTER TABLE "session" ADD CONSTRAINT "session_ibfk_1" FOREIGN KEY ("userId") REFERENCES "user" ("id") ON UPDATE CASCADE ON DELETE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
DO $$ BEGIN
  ALTER TABLE "stock_adjustment" ADD CONSTRAINT "stock_adjustment_ibfk_4" FOREIGN KEY ("metalId") REFERENCES "metal" ("id") ON UPDATE CASCADE ON DELETE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
DO $$ BEGIN
  ALTER TABLE "stock_adjustment" ADD CONSTRAINT "stock_adjustment_ibfk_5" FOREIGN KEY ("purityId") REFERENCES "purity" ("id") ON UPDATE CASCADE ON DELETE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
DO $$ BEGIN
  ALTER TABLE "stock_adjustment" ADD CONSTRAINT "stock_adjustment_ibfk_6" FOREIGN KEY ("createdById") REFERENCES "user" ("id") ON UPDATE CASCADE ON DELETE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
DO $$ BEGIN
  ALTER TABLE "stock_movement" ADD CONSTRAINT "stock_movement_ibfk_10" FOREIGN KEY ("purchaseId") REFERENCES "purchase" ("id") ON UPDATE CASCADE ON DELETE SET NULL;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
DO $$ BEGIN
  ALTER TABLE "stock_movement" ADD CONSTRAINT "stock_movement_ibfk_11" FOREIGN KEY ("saleId") REFERENCES "sale" ("id") ON UPDATE CASCADE ON DELETE SET NULL;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
DO $$ BEGIN
  ALTER TABLE "stock_movement" ADD CONSTRAINT "stock_movement_ibfk_12" FOREIGN KEY ("adjustmentId") REFERENCES "stock_adjustment" ("id") ON UPDATE CASCADE ON DELETE SET NULL;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
DO $$ BEGIN
  ALTER TABLE "stock_movement" ADD CONSTRAINT "stock_movement_ibfk_13" FOREIGN KEY ("openingStockId") REFERENCES "opening_stock" ("id") ON UPDATE CASCADE ON DELETE SET NULL;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
DO $$ BEGIN
  ALTER TABLE "stock_movement" ADD CONSTRAINT "stock_movement_ibfk_14" FOREIGN KEY ("createdById") REFERENCES "user" ("id") ON UPDATE CASCADE ON DELETE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
DO $$ BEGIN
  ALTER TABLE "stock_movement" ADD CONSTRAINT "stock_movement_ibfk_8" FOREIGN KEY ("metalId") REFERENCES "metal" ("id") ON UPDATE CASCADE ON DELETE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
DO $$ BEGIN
  ALTER TABLE "stock_movement" ADD CONSTRAINT "stock_movement_ibfk_9" FOREIGN KEY ("purityId") REFERENCES "purity" ("id") ON UPDATE CASCADE ON DELETE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
