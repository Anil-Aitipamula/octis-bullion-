import { sequelize } from "./sequelize";
import { execAddColumnSafe, runEnsureSchemaOnce } from "./ensure-schema-lock";

/** Ensure sale payment/delivery tracking columns exist (MySQL). */
export function ensureSaleSchema() {
  if (sequelize.getDialect() === "postgres") return Promise.resolve();
  return runEnsureSchemaOnce("sale", async () => {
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
        await execAddColumnSafe(`ALTER TABLE sale ADD COLUMN ${name} ${ddl}`);
      }
    }
  });
}
