import { sequelize } from "./sequelize";

let exchangeSchemaReady: Promise<void> | null = null;

const MOVEMENT_ENUM = `
  'OPENING','PURCHASE','PURCHASE_CANCEL','SALE','SALE_CANCEL',
  'ADJUSTMENT_INCREASE','ADJUSTMENT_DECREASE',
  'EXCHANGE_RECEIPT','EXCHANGE_RECEIPT_CANCEL','EXCHANGE_ISSUE','EXCHANGE_ISSUE_CANCEL',
  'REFINE_OUT','REFINE_OUT_CANCEL','REFINE_IN','REFINE_IN_CANCEL'
`;

/** Creates the exchange tables and the stock columns they post into. Existing purchase and sale rows are not changed. */
export function ensureExchangeSchema() {
  if (!exchangeSchemaReady) {
    if (sequelize.getDialect() === "postgres") {
      // Schema comes from supabase/migrations — skip request-time asserts on Vercel.
      exchangeSchemaReady = Promise.resolve();
      return exchangeSchemaReady;
    }
    exchangeSchemaReady = (async () => {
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
      for (const [column, definition] of [
        ["metalId", "VARCHAR(191) NULL"],
        ["purityId", "VARCHAR(191) NULL"],
        ["applicableRate", "DECIMAL(12,4) NULL"],
        ["metalValue", "DECIMAL(16,2) NULL"],
        ["makingCharges", "DECIMAL(16,2) NULL"],
        ["wastage", "DECIMAL(12,4) NULL"],
        ["additionalCharges", "DECIMAL(16,2) NULL"],
      ]) {
        const [rows] = await sequelize.query(
          `SELECT COUNT(*) AS n FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'exchange_item' AND COLUMN_NAME = '${column}'`
        );
        if (Number((rows as { n: number }[])[0]?.n || 0) === 0) {
          await sequelize.query(`ALTER TABLE exchange_item ADD COLUMN ${column} ${definition}`);
        }
      }

      {
        const [rows] = await sequelize.query(
          `SELECT COUNT(*) AS n FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'exchange_entry' AND COLUMN_NAME = 'targetFineWeight'`
        );
        if (Number((rows as { n: number }[])[0]?.n || 0) === 0) {
          await sequelize.query(
            `ALTER TABLE exchange_entry ADD COLUMN targetFineWeight DECIMAL(14,4) NULL`
          );
        }
      }

      for (const [column, definition] of [
        ["paymentMode", "VARCHAR(32) NULL DEFAULT 'CASH'"],
        ["bankAccountId", "VARCHAR(191) NULL"],
        ["gstPct", "DECIMAL(5,2) NULL"],
        ["gstAmount", "DECIMAL(16,2) NULL"],
      ] as const) {
        const [rows] = await sequelize.query(
          `SELECT COUNT(*) AS n FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'exchange_entry' AND COLUMN_NAME = '${column}'`
        );
        if (Number((rows as { n: number }[])[0]?.n || 0) === 0) {
          await sequelize.query(`ALTER TABLE exchange_entry ADD COLUMN ${column} ${definition}`);
        }
      }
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
           AND COLUMN_NAME = 'movementType'`
      );
      const columnType = String((typeRows as { columnType: string }[])[0]?.columnType || "");
      if (!columnType.includes("EXCHANGE_RECEIPT")) {
        await sequelize.query(
          `ALTER TABLE stock_movement MODIFY movementType ENUM(${MOVEMENT_ENUM}) NOT NULL`
        );
      }

      const [idRows] = await sequelize.query(
        `SELECT COUNT(*) AS n
         FROM information_schema.COLUMNS
         WHERE TABLE_SCHEMA = DATABASE()
           AND TABLE_NAME = 'stock_movement'
           AND COLUMN_NAME = 'exchangeId'`
      );
      const exists = Number((idRows as { n: number }[])[0]?.n || 0) > 0;
      if (!exists) {
        await sequelize.query(
          `ALTER TABLE stock_movement
             ADD COLUMN exchangeId VARCHAR(191) NULL,
             ADD KEY stock_movement_exchange (exchangeId)`
        );
      }
    })().catch((error) => {
      exchangeSchemaReady = null;
      throw error;
    });
  }
  return exchangeSchemaReady;
}
