import { sequelize } from "./sequelize";

/** Run once per process — avoid schema checks on every /sales request. */
let ensurePromise: Promise<void> | null = null;

/** Ensure sale payment/delivery tracking columns exist (MySQL). */
export async function ensureSaleSchema() {
  if (sequelize.getDialect() === "postgres") return;
  if (ensurePromise) return ensurePromise;
  ensurePromise = (async () => {
    const columns = [
      ["paymentDone", "TINYINT(1) NOT NULL DEFAULT 0"],
      ["deliveryDone", "TINYINT(1) NOT NULL DEFAULT 0"],
    ] as const;

    for (const [name, ddl] of columns) {
      const [rows] = await sequelize.query(
        `SELECT 1 AS ok FROM information_schema.columns
         WHERE table_schema = DATABASE() AND table_name = 'sale' AND column_name = :name`,
        { replacements: { name } },
      );
      if ((rows as unknown[]).length === 0) {
        await sequelize.query(`ALTER TABLE sale ADD COLUMN ${name} ${ddl}`);
      }
    }
  })().catch((err) => {
    ensurePromise = null;
    throw err;
  });
  return ensurePromise;
}
