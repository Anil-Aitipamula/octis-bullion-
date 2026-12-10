import { sequelize } from "./sequelize";

let exchangeSchemaReady: Promise<void> | null = null;

const MOVEMENT_ENUM = `
  'OPENING','PURCHASE','PURCHASE_CANCEL','SALE','SALE_CANCEL',
  'ADJUSTMENT_INCREASE','ADJUSTMENT_DECREASE',
  'EXCHANGE_RECEIPT','EXCHANGE_RECEIPT_CANCEL','EXCHANGE_ISSUE','EXCHANGE_ISSUE_CANCEL',
  'REFINE_OUT','REFINE_OUT_CANCEL','REFINE_IN','REFINE_IN_CANCEL'
`;

async function columnExists(table: string, column: string): Promise<boolean> {
  const postgres = sequelize.getDialect() === "postgres";
  const result = await sequelize.query(
    postgres
      ? `SELECT 1 AS ok FROM information_schema.columns
         WHERE table_schema = current_schema()
           AND table_name = :table
           AND column_name = :column`
      : `SELECT 1 AS ok FROM information_schema.columns
         WHERE table_schema = DATABASE()
           AND table_name = :table
           AND column_name = :column`,
    { replacements: { table, column } },
  );
  const rows = Array.isArray(result) ? result[0] : result;
  return Array.isArray(rows) && rows.length > 0;
}

/** Ensure exchange_entry GST / settlement columns exist (MySQL + Postgres). */
async function ensureExchangeEntryColumns() {
  const postgres = sequelize.getDialect() === "postgres";
  const columns: Array<{ name: string; mysql: string; postgres: string }> = [
    { name: "targetFineWeight", mysql: "DECIMAL(14,4) NULL", postgres: "numeric(14,4)" },
    { name: "paymentMode", mysql: "VARCHAR(32) NULL DEFAULT 'CASH'", postgres: "varchar(32) DEFAULT 'CASH'" },
    { name: "bankAccountId", mysql: "VARCHAR(191) NULL", postgres: "varchar(191)" },
    { name: "gstPct", mysql: "DECIMAL(5,2) NULL", postgres: "numeric(5,2)" },
    { name: "gstAmount", mysql: "DECIMAL(16,2) NULL", postgres: "numeric(16,2)" },
  ];

  for (const column of columns) {
    if (await columnExists("exchange_entry", column.name)) continue;
    try {
      if (postgres) {
        await sequelize.query(
          `ALTER TABLE exchange_entry ADD COLUMN "${column.name}" ${column.postgres}`,
        );
      } else {
        await sequelize.query(
          `ALTER TABLE exchange_entry ADD COLUMN ${column.name} ${column.mysql}`,
        );
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : "";
      if (!/duplicate column|already exists/i.test(message)) throw error;
    }
  }
}

/** Ensure exchange_item commercial columns exist (MySQL + Postgres). */
async function ensureExchangeItemColumns() {
  const postgres = sequelize.getDialect() === "postgres";
  const columns: Array<{ name: string; mysql: string; postgres: string }> = [
    { name: "metalId", mysql: "VARCHAR(191) NULL", postgres: "varchar(191)" },
    { name: "purityId", mysql: "VARCHAR(191) NULL", postgres: "varchar(191)" },
    { name: "applicableRate", mysql: "DECIMAL(12,4) NULL", postgres: "numeric(12,4)" },
    { name: "metalValue", mysql: "DECIMAL(16,2) NULL", postgres: "numeric(16,2)" },
    { name: "makingCharges", mysql: "DECIMAL(16,2) NULL", postgres: "numeric(16,2)" },
    { name: "wastage", mysql: "DECIMAL(12,4) NULL", postgres: "numeric(12,4)" },
    { name: "additionalCharges", mysql: "DECIMAL(16,2) NULL", postgres: "numeric(16,2)" },
  ];

  for (const column of columns) {
    if (await columnExists("exchange_item", column.name)) continue;
    try {
      if (postgres) {
        await sequelize.query(
          `ALTER TABLE exchange_item ADD COLUMN "${column.name}" ${column.postgres}`,
        );
      } else {
        await sequelize.query(
          `ALTER TABLE exchange_item ADD COLUMN ${column.name} ${column.mysql}`,
        );
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : "";
      if (!/duplicate column|already exists/i.test(message)) throw error;
    }
  }
}

/** Creates the exchange tables and the stock columns they post into. Existing purchase and sale rows are not changed. */
export function ensureExchangeSchema() {
  if (!exchangeSchemaReady) {
    exchangeSchemaReady = (async () => {
      const postgres = sequelize.getDialect() === "postgres";

      if (postgres) {
        // Hosted Postgres may lag migrations; add missing columns at request time.
        await ensureExchangeEntryColumns();
        await ensureExchangeItemColumns();
        return;
      }

      await sequelize.query(`
        CREATE TABLE IF NOT EXISTS exchange_entry (
          id VARCHAR(191) NOT NULL,
          voucherNumber VARCHAR(100) NOT NULL,
          date DATETIME NOT NULL,
          metalId VARCHAR(191) NOT NULL,
          purityId VARCHAR(191) NULL,
          counterpartyId VARCHAR(191) NULL,
          partyName VARCHAR(191) NOT NULL,
          contactNumber VARCHAR(50) NULL,
          ledgerAction VARCHAR(191) NULL,
          mode ENUM('EXCHANGE','PURCHASE','SELL') NOT NULL,
          makingType VARCHAR(100) NULL,
          makingAmount DECIMAL(16,2) NULL,
          grossWeight DECIMAL(14,4) NOT NULL,
          fineWeight DECIMAL(14,4) NULL,
          purchaseRate DECIMAL(12,4) NULL,
          purchaseDiscount DECIMAL(16,2) NULL,
          purchaseReceipt DECIMAL(16,2) NULL,
          sellRate DECIMAL(12,4) NULL,
          sellDiscount DECIMAL(16,2) NULL,
          sellCharges DECIMAL(16,2) NULL,
          sellReceipt DECIMAL(16,2) NULL,
          status ENUM('DRAFT','POSTED','CANCELLED') NOT NULL,
          cancelReason TEXT NULL,
          cancelledAt DATETIME NULL,
          createdById VARCHAR(191) NOT NULL,
          createdAt DATETIME NOT NULL,
          updatedAt DATETIME NOT NULL,
          PRIMARY KEY (id),
          UNIQUE KEY exchange_entry_voucher (voucherNumber),
          KEY exchange_entry_metal (metalId),
          KEY exchange_entry_party (counterpartyId),
          KEY exchange_entry_status (status)
        )
      `);
      await sequelize.query(`
        CREATE TABLE IF NOT EXISTS exchange_item (
          id VARCHAR(191) NOT NULL,
          exchangeId VARCHAR(191) NOT NULL,
          lineNumber INT NOT NULL,
          itemCode VARCHAR(100) NULL,
          itemName VARCHAR(191) NULL,
          metalId VARCHAR(191) NULL,
          purityId VARCHAR(191) NULL,
          grossWeight DECIMAL(14,4) NOT NULL,
          touch DECIMAL(12,4) NULL,
          point DECIMAL(12,4) NULL,
          actualTouch DECIMAL(12,4) NULL,
          fineWeight DECIMAL(14,4) NULL,
          applicableRate DECIMAL(12,4) NULL,
          metalValue DECIMAL(16,2) NULL,
          createdAt DATETIME NOT NULL,
          updatedAt DATETIME NOT NULL,
          PRIMARY KEY (id),
          UNIQUE KEY exchange_item_line (exchangeId, lineNumber),
          CONSTRAINT exchange_item_entry_fk FOREIGN KEY (exchangeId) REFERENCES exchange_entry (id) ON DELETE CASCADE
        )
      `);

      await ensureExchangeItemColumns();
      await ensureExchangeEntryColumns();

      // Allow OTHER (cash+bank split) on older ENUM columns.
      {
        const [rows] = await sequelize.query(
          `SELECT COLUMN_TYPE AS columnType FROM information_schema.COLUMNS
           WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'exchange_entry' AND COLUMN_NAME = 'paymentMode'`,
        );
        const columnType = String((rows as { columnType: string }[])[0]?.columnType || "");
        if (columnType.startsWith("enum(") && !columnType.includes("OTHER")) {
          await sequelize.query(
            `ALTER TABLE exchange_entry MODIFY paymentMode VARCHAR(32) NULL DEFAULT 'CASH'`,
          );
        }
      }

      const [typeRows] = await sequelize.query(
        `SELECT COLUMN_TYPE AS columnType
         FROM information_schema.COLUMNS
         WHERE TABLE_SCHEMA = DATABASE()
           AND TABLE_NAME = 'stock_movement'
           AND COLUMN_NAME = 'movementType'`,
      );
      const columnType = String((typeRows as { columnType: string }[])[0]?.columnType || "");
      if (!columnType.includes("EXCHANGE_RECEIPT")) {
        await sequelize.query(
          `ALTER TABLE stock_movement MODIFY movementType ENUM(${MOVEMENT_ENUM}) NOT NULL`,
        );
      }

      if (!(await columnExists("stock_movement", "exchangeId"))) {
        await sequelize.query(
          `ALTER TABLE stock_movement
             ADD COLUMN exchangeId VARCHAR(191) NULL,
             ADD KEY stock_movement_exchange (exchangeId)`,
        );
      }
    })().catch((error) => {
      exchangeSchemaReady = null;
      throw error;
    });
  }
  return exchangeSchemaReady;
}
