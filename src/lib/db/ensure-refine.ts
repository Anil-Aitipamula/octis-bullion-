import { sequelize } from "./sequelize";
import { assertPostgresTables } from "./postgres-schema";

let refineSchemaReady: Promise<void> | null = null;

/** Creates the refine register. It does not alter stock_movement. */
export function ensureRefineSchema() {
  if (!refineSchemaReady) {
    if (sequelize.getDialect() === "postgres") {
      refineSchemaReady = assertPostgresTables(["refine_entry"]);
      return refineSchemaReady;
    }
    refineSchemaReady = sequelize.query(`
      CREATE TABLE IF NOT EXISTS refine_entry (
        id VARCHAR(191) NOT NULL,
        voucherNumber VARCHAR(100) NOT NULL,
        date DATETIME NOT NULL,
        metalId VARCHAR(191) NOT NULL,
        counterpartyId VARCHAR(191) NULL,
        partyName VARCHAR(191) NOT NULL,
        contactNumber VARCHAR(50) NULL,
        itemCode VARCHAR(100) NULL,
        itemName VARCHAR(191) NULL,
        outWeight DECIMAL(14,4) NOT NULL,
        outFine DECIMAL(14,4) NOT NULL,
        touch DECIMAL(12,4) NOT NULL,
        inFine DECIMAL(14,4) NOT NULL,
        actualTouch DECIMAL(12,4) NULL,
        actualFine DECIMAL(14,4) NULL,
        loss DECIMAL(14,4) NULL,
        createdById VARCHAR(191) NOT NULL,
        createdAt DATETIME NOT NULL,
        updatedAt DATETIME NOT NULL,
        PRIMARY KEY (id),
        UNIQUE KEY refine_entry_voucher (voucherNumber),
        KEY refine_entry_date (date),
        KEY refine_entry_metal (metalId),
        KEY refine_entry_party (counterpartyId)
      )
    `).then(() => undefined).catch((error) => {
      refineSchemaReady = null;
      throw error;
    });
  }
  return refineSchemaReady;
}
