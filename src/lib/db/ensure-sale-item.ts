import { sequelize } from "./sequelize";
import { assertPostgresTables } from "./postgres-schema";

let saleItemSchemaReady: Promise<void> | null = null;

/** Creates sale_item and copies each existing sale into one item row. Existing sale rows are left in place. */
export function ensureSaleItemSchema() {
  if (!saleItemSchemaReady) {
    if (sequelize.getDialect() === "postgres") {
      saleItemSchemaReady = (async () => {
        await assertPostgresTables(["sale_item", "sale"]);
        await sequelize.query(`
          INSERT INTO sale_item (
            id, "saleId", "lineNumber", "metalId", "purityId", "weightGrams", "ratePerGram",
            "totalAmount", "makingCharge", "createdAt", "updatedAt"
          )
          SELECT gen_random_uuid()::text, s.id, 1, s."metalId", s."purityId", s."weightGrams", s."ratePerGram",
                 s."totalAmount", s."makingCharge", CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
          FROM sale s
          LEFT JOIN sale_item si ON si."saleId" = s.id
          WHERE si.id IS NULL
        `);
      })().catch((error) => {
        saleItemSchemaReady = null;
        throw error;
      });
      return saleItemSchemaReady;
    }
    saleItemSchemaReady = (async () => {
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
    })().catch((error) => {
      saleItemSchemaReady = null;
      throw error;
    });
  }
  return saleItemSchemaReady;
}
