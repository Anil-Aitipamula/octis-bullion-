import { sequelize } from "./sequelize";

let saleItemSchemaReady: Promise<void> | null = null;

async function columnExists(table: string, column: string): Promise<boolean> {
  const postgres = sequelize.getDialect() === "postgres";
  const result = await sequelize.query(
    postgres
      ? `SELECT 1 AS ok FROM information_schema.columns
         WHERE table_schema = current_schema()
           AND LOWER(table_name) = LOWER(:table)
           AND LOWER(column_name) = LOWER(:column)`
      : `SELECT 1 AS ok FROM information_schema.columns
         WHERE table_schema = DATABASE()
           AND LOWER(table_name) = LOWER(:table)
           AND LOWER(column_name) = LOWER(:column)`,
    { replacements: { table, column } }
  );
  const rows = Array.isArray(result) ? result[0] : result;
  return Array.isArray(rows) && rows.length > 0;
}

/** Ensure commercial / denomination columns exist on sale_item (MySQL + Postgres). */
async function ensureSaleCommercialSchema() {
  const postgres = sequelize.getDialect() === "postgres";
  const columns: Array<{ name: string; mysql: string; postgres: string }> = [
    { name: "origin", mysql: "VARCHAR(191) NULL", postgres: "varchar(191)" },
    { name: "discountAmount", mysql: "DECIMAL(16,2) NULL", postgres: "numeric(16,2)" },
    { name: "otherCharges", mysql: "DECIMAL(16,2) NULL", postgres: "numeric(16,2)" },
    { name: "quantity", mysql: "DECIMAL(14,4) NULL", postgres: "numeric(14,4)" },
    { name: "unit", mysql: "VARCHAR(40) NULL", postgres: "varchar(40)" },
    { name: "calculatedWeight", mysql: "DECIMAL(14,4) NULL", postgres: "numeric(14,4)" },
    { name: "tdsAmount", mysql: "DECIMAL(16,2) NULL", postgres: "numeric(16,2)" },
    { name: "denominationId", mysql: "VARCHAR(191) NULL", postgres: "varchar(191)" },
    { name: "itemCode", mysql: "VARCHAR(100) NULL", postgres: "varchar(100)" },
    { name: "itemName", mysql: "VARCHAR(191) NULL", postgres: "varchar(191)" },
    { name: "makingCharge", mysql: "DECIMAL(16,2) NULL", postgres: "numeric(16,2)" },
    { name: "bookingRatePerGram", mysql: "DECIMAL(12,4) NULL", postgres: "numeric(12,4)" },
    { name: "gstPct", mysql: "DECIMAL(5,2) NULL", postgres: "numeric(5,2)" },
    { name: "gstAmount", mysql: "DECIMAL(16,2) NULL", postgres: "numeric(16,2)" },
  ];

  for (const column of columns) {
    if (await columnExists("sale_item", column.name)) continue;
    try {
      if (postgres) {
        await sequelize.query(
          `ALTER TABLE sale_item ADD COLUMN "${column.name}" ${column.postgres}`
        );
      } else {
        await sequelize.query(
          `ALTER TABLE sale_item ADD COLUMN ${column.name} ${column.mysql}`
        );
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : "";
      if (!/duplicate column|already exists/i.test(message)) throw error;
    }
  }

  if (postgres) return;

  await sequelize.query(`
    CREATE TABLE IF NOT EXISTS sale_rate_history (
      id VARCHAR(191) NOT NULL,
      saleId VARCHAR(191) NOT NULL,
      lineNumber INT NOT NULL,
      previousRatePerGram DECIMAL(12,4) NOT NULL,
      previousTotalAmount DECIMAL(16,2) NOT NULL,
      newRatePerGram DECIMAL(12,4) NOT NULL,
      newTotalAmount DECIMAL(16,2) NOT NULL,
      provisionalRate DECIMAL(12,4) NULL,
      fixingNotes TEXT NULL,
      actorId VARCHAR(191) NOT NULL,
      createdAt DATETIME NOT NULL,
      PRIMARY KEY (id),
      KEY sale_rate_history_sale (saleId)
    )
  `);
}

/** Creates sale_item (MySQL) and ensures commercial columns exist on both dialects. */
export function ensureSaleItemSchema() {
  if (!saleItemSchemaReady) {
    saleItemSchemaReady = (async () => {
      const postgres = sequelize.getDialect() === "postgres";

      if (!postgres) {
        await sequelize.query(`
          CREATE TABLE IF NOT EXISTS sale_item (
            id VARCHAR(191) NOT NULL,
            saleId VARCHAR(191) NOT NULL,
            lineNumber INT NOT NULL,
            itemCode VARCHAR(100) NULL,
            itemName VARCHAR(191) NULL,
            metalId VARCHAR(191) NOT NULL,
            purityId VARCHAR(191) NOT NULL,
            weightGrams DECIMAL(14,4) NOT NULL,
            ratePerGram DECIMAL(12,4) NOT NULL,
            totalAmount DECIMAL(16,2) NOT NULL,
            makingCharge DECIMAL(16,2) NULL,
            bookingRatePerGram DECIMAL(12,4) NULL,
            createdAt DATETIME NOT NULL,
            updatedAt DATETIME NOT NULL,
            PRIMARY KEY (id),
            UNIQUE KEY sale_item_sale_line (saleId, lineNumber),
            KEY sale_item_metal_purity (metalId, purityId),
            CONSTRAINT sale_item_sale_fk FOREIGN KEY (saleId) REFERENCES sale (id) ON DELETE CASCADE
          )
        `);
        await sequelize.query(`
          INSERT INTO sale_item (
            id, saleId, lineNumber, metalId, purityId, weightGrams, ratePerGram,
            totalAmount, makingCharge, createdAt, updatedAt
          )
          SELECT UUID(), s.id, 1, s.metalId, s.purityId, s.weightGrams, s.ratePerGram,
                 s.totalAmount, s.makingCharge, NOW(), NOW()
          FROM sale s
          LEFT JOIN sale_item si ON si.saleId = s.id
          WHERE si.id IS NULL
        `);
      }

      await ensureSaleCommercialSchema();
    })().catch((error) => {
      saleItemSchemaReady = null;
      throw error;
    });
  }
  return saleItemSchemaReady;
}
