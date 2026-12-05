import { sequelize } from "./sequelize";

/** Run once per process — avoid information_schema round-trips on every /purchases load. */
let ensurePromise: Promise<void> | null = null;

/** Ensure purchase payment/delivery/MC columns exist. */
export async function ensurePurchaseSchema() {
  if (ensurePromise) return ensurePromise;
  ensurePromise = (async () => {
    const postgres = sequelize.getDialect() === "postgres";
    const columns: Array<{ name: string; mysql: string; postgres: string }> = [
      { name: "paymentDone", mysql: "TINYINT(1) NOT NULL DEFAULT 0", postgres: "boolean NOT NULL DEFAULT false" },
      { name: "deliveryDone", mysql: "TINYINT(1) NOT NULL DEFAULT 0", postgres: "boolean NOT NULL DEFAULT false" },
      { name: "makingCharge", mysql: "DECIMAL(16,2) NULL", postgres: "numeric(16,2)" },
      { name: "discountAmount", mysql: "DECIMAL(16,2) NULL", postgres: "numeric(16,2)" },
      { name: "gstPct", mysql: "DECIMAL(5,2) NULL", postgres: "numeric(5,2)" },
      { name: "gstAmount", mysql: "DECIMAL(16,2) NULL", postgres: "numeric(16,2)" },
      { name: "itemCode", mysql: "VARCHAR(100) NULL", postgres: "varchar(100)" },
      { name: "itemName", mysql: "VARCHAR(191) NULL", postgres: "varchar(191)" },
      { name: "denominationId", mysql: "VARCHAR(191) NULL", postgres: "varchar(191)" },
    ];

    for (const column of columns) {
      if (postgres) {
        const [rows] = await sequelize.query(
          `SELECT 1 AS ok FROM information_schema.columns
           WHERE table_schema = current_schema() AND table_name = 'purchase' AND column_name = :name`,
          { replacements: { name: column.name } },
        );
        if ((rows as unknown[]).length === 0) {
          await sequelize.query(`ALTER TABLE purchase ADD COLUMN "${column.name}" ${column.postgres}`);
        }
        continue;
      }

      const [rows] = await sequelize.query(
        `SELECT 1 AS ok FROM information_schema.columns
         WHERE table_schema = DATABASE() AND table_name = 'purchase' AND column_name = :name`,
        { replacements: { name: column.name } },
      );
      if ((rows as unknown[]).length === 0) {
        await sequelize.query(`ALTER TABLE purchase ADD COLUMN ${column.name} ${column.mysql}`);
      }
    }
  })().catch((err) => {
    ensurePromise = null;
    throw err;
  });
  return ensurePromise;
}
