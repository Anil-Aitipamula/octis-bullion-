import { sequelize } from "./sequelize";

export async function ensureOperationalSchema() {
  if (sequelize.getDialect() === "postgres") return;
  await sequelize.query(`
    CREATE TABLE IF NOT EXISTS operational_record (
      id VARCHAR(191) NOT NULL PRIMARY KEY,
      kind VARCHAR(40) NOT NULL,
      recordNumber VARCHAR(100) NOT NULL UNIQUE,
      date DATETIME NOT NULL,
      partyName VARCHAR(191) NULL,
      counterpartyId VARCHAR(191) NULL,
      status VARCHAR(40) NOT NULL,
      title VARCHAR(191) NULL,
      detail TEXT NULL,
      weight DECIMAL(14,4) NULL,
      amount DECIMAL(16,2) NULL,
      dueDate DATE NULL,
      reference VARCHAR(191) NULL,
      metalId VARCHAR(191) NULL,
      purityId VARCHAR(191) NULL,
      ratePerGram DECIMAL(14,4) NULL,
      fulfilledWeight DECIMAL(14,4) NOT NULL DEFAULT 0,
      linkedSaleId VARCHAR(191) NULL,
      createdById VARCHAR(191) NOT NULL,
      createdAt DATETIME NOT NULL,
      updatedAt DATETIME NOT NULL,
      KEY operational_kind_status (kind, status)
    )
  `);
  const columns = [
    ["metalId", "VARCHAR(191) NULL"],
    ["purityId", "VARCHAR(191) NULL"],
    ["ratePerGram", "DECIMAL(14,4) NULL"],
    ["fulfilledWeight", "DECIMAL(14,4) NOT NULL DEFAULT 0"],
    ["linkedSaleId", "VARCHAR(191) NULL"],
  ];
  for (const [name, ddl] of columns) {
    const [rows] = await sequelize.query(
      `SELECT 1 AS ok FROM information_schema.columns WHERE table_schema = DATABASE() AND table_name = 'operational_record' AND column_name = :name`,
      { replacements: { name } }
    );
    if ((rows as unknown[]).length === 0) {
      await sequelize.query(`ALTER TABLE operational_record ADD COLUMN ${name} ${ddl}`);
    }
  }
  await sequelize.query(`
    CREATE TABLE IF NOT EXISTS operational_event (
      id VARCHAR(191) NOT NULL PRIMARY KEY,
      recordId VARCHAR(191) NOT NULL,
      action VARCHAR(40) NOT NULL,
      previousStatus VARCHAR(40) NULL,
      newStatus VARCHAR(40) NULL,
      detail TEXT NULL,
      saleId VARCHAR(191) NULL,
      weight DECIMAL(14,4) NULL,
      actorId VARCHAR(191) NOT NULL,
      sortKey BIGINT NOT NULL DEFAULT 0,
      createdAt DATETIME(3) NOT NULL,
      KEY operational_event_record (recordId)
    )
  `);
  await sequelize.query("ALTER TABLE operational_event MODIFY createdAt DATETIME(3) NOT NULL").catch(() => undefined);
  const [sortColumn] = await sequelize.query(`SELECT 1 AS ok FROM information_schema.columns WHERE table_schema = DATABASE() AND table_name = 'operational_event' AND column_name = 'sortKey'`);
  if ((sortColumn as unknown[]).length === 0) await sequelize.query(`ALTER TABLE operational_event ADD COLUMN sortKey BIGINT NOT NULL DEFAULT 0`);
  await sequelize.query(`
    CREATE TABLE IF NOT EXISTS operational_link (
      id VARCHAR(191) NOT NULL PRIMARY KEY,
      recordId VARCHAR(191) NOT NULL,
      saleId VARCHAR(191) NOT NULL,
      weight DECIMAL(14,4) NOT NULL,
      status ENUM('ACTIVE','REVERSED') NOT NULL DEFAULT 'ACTIVE',
      actorId VARCHAR(191) NOT NULL,
      createdAt DATETIME NOT NULL,
      UNIQUE KEY operational_link_sale (recordId, saleId)
    )
  `);
}
