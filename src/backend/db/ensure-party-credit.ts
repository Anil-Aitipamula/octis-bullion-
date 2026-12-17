import { sequelize } from "./sequelize";
import { execAddColumnSafe, runEnsureSchemaOnce } from "./ensure-schema-lock";

async function ensureColumn(table: string, name: string, mysqlDdl: string, postgresDdl: string) {
  const postgres = sequelize.getDialect() === "postgres";
  const [rows] = await sequelize.query(
    postgres
      ? `SELECT 1 AS ok FROM information_schema.columns
         WHERE table_schema = current_schema() AND table_name = :table AND column_name = :name`
      : `SELECT 1 AS ok FROM information_schema.columns
         WHERE table_schema = DATABASE() AND table_name = :table AND column_name = :name`,
    { replacements: { table, name } },
  );
  if ((rows as unknown[]).length === 0) {
    await execAddColumnSafe(
      postgres
        ? `ALTER TABLE "${table}" ADD COLUMN "${name}" ${postgresDdl}`
        : `ALTER TABLE ${table} ADD COLUMN ${name} ${mysqlDdl}`,
    );
  }
}

export function ensurePartyCreditSchema(): Promise<void> {
  return runEnsureSchemaOnce("partyCredit_v3_paymentId", async () => {
    const postgres = sequelize.getDialect() === "postgres";
    if (postgres) {
      await sequelize.query(`
        CREATE TABLE IF NOT EXISTS party_credit_entry (
          id varchar(191) PRIMARY KEY,
          "counterpartyId" varchar(191) NOT NULL,
          "creditBook" varchar(16) NOT NULL,
          "entryType" varchar(24) NOT NULL,
          amount numeric(16,2) NOT NULL,
          "balanceAfter" numeric(16,2) NOT NULL,
          "saleId" varchar(191),
          "purchaseId" varchar(191),
          "exchangeId" varchar(191),
          "paymentId" varchar(191),
          reference varchar(120),
          description varchar(255),
          "createdById" varchar(191) NOT NULL,
          "createdAt" timestamptz NOT NULL DEFAULT now()
        );
        CREATE INDEX IF NOT EXISTS idx_party_credit_party_book ON party_credit_entry ("counterpartyId", "creditBook");
        CREATE INDEX IF NOT EXISTS idx_party_credit_sale ON party_credit_entry ("saleId");
        CREATE INDEX IF NOT EXISTS idx_party_credit_purchase ON party_credit_entry ("purchaseId");
        CREATE INDEX IF NOT EXISTS idx_party_credit_exchange ON party_credit_entry ("exchangeId");
        CREATE INDEX IF NOT EXISTS idx_party_credit_payment ON party_credit_entry ("paymentId");
        CREATE TABLE IF NOT EXISTS party_write_off (
          id varchar(191) PRIMARY KEY,
          "writeOffNumber" varchar(100) NOT NULL UNIQUE,
          "counterpartyId" varchar(191) NOT NULL,
          book varchar(24) NOT NULL,
          amount numeric(16,2) NOT NULL,
          date timestamptz NOT NULL DEFAULT now(),
          "saleId" varchar(191),
          "purchaseId" varchar(191),
          "exchangeId" varchar(191),
          "paymentId" varchar(191),
          reason varchar(255),
          status varchar(16) NOT NULL DEFAULT 'POSTED',
          "cancelledAt" timestamptz,
          "cancelledById" varchar(191),
          "cancelReason" varchar(255),
          "createdById" varchar(191) NOT NULL,
          "createdAt" timestamptz NOT NULL DEFAULT now()
        );
        CREATE INDEX IF NOT EXISTS idx_party_write_off_party ON party_write_off ("counterpartyId", status);
      `);
    } else {
      await sequelize.query(`
        CREATE TABLE IF NOT EXISTS party_credit_entry (
          id VARCHAR(191) NOT NULL PRIMARY KEY,
          counterpartyId VARCHAR(191) NOT NULL,
          creditBook ENUM('CUSTOMER','VENDOR') NOT NULL,
          entryType ENUM('OVERPAYMENT','APPLIED','REVERSAL','ADJUSTMENT') NOT NULL,
          amount DECIMAL(16,2) NOT NULL,
          balanceAfter DECIMAL(16,2) NOT NULL,
          saleId VARCHAR(191) NULL,
          purchaseId VARCHAR(191) NULL,
          exchangeId VARCHAR(191) NULL,
          paymentId VARCHAR(191) NULL,
          reference VARCHAR(120) NULL,
          description VARCHAR(255) NULL,
          createdById VARCHAR(191) NOT NULL,
          createdAt DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
          INDEX idx_party_credit_party_book (counterpartyId, creditBook),
          INDEX idx_party_credit_sale (saleId),
          INDEX idx_party_credit_purchase (purchaseId),
          INDEX idx_party_credit_exchange (exchangeId),
          INDEX idx_party_credit_payment (paymentId)
        )
      `);
      await sequelize.query(`
        CREATE TABLE IF NOT EXISTS party_write_off (
          id VARCHAR(191) NOT NULL PRIMARY KEY,
          writeOffNumber VARCHAR(100) NOT NULL UNIQUE,
          counterpartyId VARCHAR(191) NOT NULL,
          book ENUM('RECEIVABLE','PAYABLE','STORE_CREDIT','VENDOR_CREDIT') NOT NULL,
          amount DECIMAL(16,2) NOT NULL,
          date DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
          saleId VARCHAR(191) NULL,
          purchaseId VARCHAR(191) NULL,
          exchangeId VARCHAR(191) NULL,
          paymentId VARCHAR(191) NULL,
          reason VARCHAR(255) NULL,
          status ENUM('POSTED','CANCELLED') NOT NULL DEFAULT 'POSTED',
          cancelledAt DATETIME NULL,
          cancelledById VARCHAR(191) NULL,
          cancelReason VARCHAR(255) NULL,
          createdById VARCHAR(191) NOT NULL,
          createdAt DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
          INDEX idx_party_write_off_party (counterpartyId, status),
          INDEX idx_party_write_off_book (book),
          INDEX idx_party_write_off_date (date)
        )
      `);
    }

    await ensureColumn("counterparty", "storeCreditBalance", "DECIMAL(16,2) NOT NULL DEFAULT 0.00", "numeric(16,2) NOT NULL DEFAULT 0");
    await ensureColumn("counterparty", "vendorCreditBalance", "DECIMAL(16,2) NOT NULL DEFAULT 0.00", "numeric(16,2) NOT NULL DEFAULT 0");

    await ensureColumn("party_write_off", "paymentId", "VARCHAR(191) NULL", "varchar(191)");

    for (const table of ["sale", "purchase", "exchange_entry"]) {
      await ensureColumn(table, "creditUsed", "DECIMAL(16,2) NOT NULL DEFAULT 0.00", "numeric(16,2) NOT NULL DEFAULT 0");
      await ensureColumn(table, "excessCredit", "DECIMAL(16,2) NOT NULL DEFAULT 0.00", "numeric(16,2) NOT NULL DEFAULT 0");
      await ensureColumn(table, "writeOffAmount", "DECIMAL(16,2) NOT NULL DEFAULT 0.00", "numeric(16,2) NOT NULL DEFAULT 0");
    }
  });
}
