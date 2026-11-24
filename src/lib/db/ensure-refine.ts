import { sequelize } from "./sequelize";
import { assertPostgresTables } from "./postgres-schema";

let refineSchemaReady: Promise<void> | null = null;

/** Creates the refine register. It does not alter stock_movement. */
export function ensureRefineSchema() {
  if (!refineSchemaReady) {
    if (sequelize.getDialect() === "postgres") {
      refineSchemaReady = assertPostgresTables(["refine_entry", "refine_pl_transfer"]);
      return refineSchemaReady;
    }
    refineSchemaReady = sequelize.query(`
      CREATE TABLE IF NOT EXISTS refine_entry (
        id VARCHAR(191) NOT NULL,
        voucherNumber VARCHAR(100) NOT NULL,
        date DATETIME NOT NULL,
        metalId VARCHAR(191) NOT NULL,
        inputMetalId VARCHAR(191) NULL,
        outputMetalId VARCHAR(191) NULL,
        inputPurityId VARCHAR(191) NULL,
        outputPurityId VARCHAR(191) NULL,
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
        inputWeight DECIMAL(14,4) NULL,
        refiningCharge DECIMAL(16,2) NULL,
        reference VARCHAR(191) NULL,
        notes TEXT NULL,
        createdById VARCHAR(191) NOT NULL,
        createdAt DATETIME NOT NULL,
        updatedAt DATETIME NOT NULL,
        PRIMARY KEY (id),
        UNIQUE KEY refine_entry_voucher (voucherNumber),
        KEY refine_entry_date (date),
        KEY refine_entry_metal (metalId),
        KEY refine_entry_party (counterpartyId)
      )
    `).then(async () => {
      for (const [column, definition] of [
        ["inputMetalId", "VARCHAR(191) NULL"], ["outputMetalId", "VARCHAR(191) NULL"],
        ["inputPurityId", "VARCHAR(191) NULL"], ["outputPurityId", "VARCHAR(191) NULL"],
        ["inputWeight", "DECIMAL(14,4) NULL"], ["refiningCharge", "DECIMAL(16,2) NULL"],
        ["reference", "VARCHAR(191) NULL"], ["notes", "TEXT NULL"],
      ]) {
        const [rows] = await sequelize.query(`SELECT COUNT(*) AS n FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'refine_entry' AND COLUMN_NAME = '${column}'`);
        if (Number((rows as { n: number }[])[0]?.n || 0) === 0) await sequelize.query(`ALTER TABLE refine_entry ADD COLUMN ${column} ${definition}`);
      }
      await sequelize.query(`CREATE TABLE IF NOT EXISTS refine_pl_transfer (
        id VARCHAR(191) NOT NULL, refineId VARCHAR(191) NOT NULL, transferDate DATETIME NOT NULL,
        amount DECIMAL(16,2) NOT NULL, destinationAccount VARCHAR(191) NOT NULL,
        status ENUM('PENDING_APPROVAL','CANCELLED') NOT NULL, reference VARCHAR(191) NULL, notes TEXT NULL,
        cancelReason TEXT NULL, cancelledAt DATETIME NULL, createdById VARCHAR(191) NOT NULL,
        createdAt DATETIME NOT NULL, updatedAt DATETIME NOT NULL, PRIMARY KEY (id),
        KEY refine_pl_transfer_refine (refineId), KEY refine_pl_transfer_status (status),
        CONSTRAINT refine_pl_transfer_entry_fk FOREIGN KEY (refineId) REFERENCES refine_entry(id) ON DELETE RESTRICT
      )`);
    }).catch((error) => {
      refineSchemaReady = null;
      throw error;
    });
  }
  return refineSchemaReady;
}
