import { sequelize } from "./sequelize";

/** Ensure purchase payment/delivery tracking columns exist (MySQL). */
export async function ensurePurchaseSchema() {
  if (sequelize.getDialect() === "postgres") return;

  const columns = [
    ["paymentDone", "TINYINT(1) NOT NULL DEFAULT 0"],
    ["deliveryDone", "TINYINT(1) NOT NULL DEFAULT 0"],
  ] as const;

  for (const [name, ddl] of columns) {
    const [rows] = await sequelize.query(
      `SELECT 1 AS ok FROM information_schema.columns
       WHERE table_schema = DATABASE() AND table_name = 'purchase' AND column_name = :name`,
      { replacements: { name } },
    );
    if ((rows as unknown[]).length === 0) {
      await sequelize.query(`ALTER TABLE purchase ADD COLUMN ${name} ${ddl}`);
    }
  }
}
