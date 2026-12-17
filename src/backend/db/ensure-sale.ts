import { QueryTypes } from "sequelize";
import { sequelize } from "./sequelize";
import { execAddColumnSafe, runEnsureSchemaOnce } from "./ensure-schema-lock";

/** Ensure sale payment/delivery/bookedFor tracking columns exist (MySQL + Postgres). */
export function ensureSaleSchema() {
  return runEnsureSchemaOnce("sale_v2_bookedFor", async () => {
    const postgres = sequelize.getDialect() === "postgres";
    const columns: Array<{ name: string; mysql: string; postgres: string }> = [
      { name: "paymentDone", mysql: "TINYINT(1) NOT NULL DEFAULT 0", postgres: "boolean NOT NULL DEFAULT false" },
      { name: "deliveryDone", mysql: "TINYINT(1) NOT NULL DEFAULT 0", postgres: "boolean NOT NULL DEFAULT false" },
      { name: "bookedForCounterpartyId", mysql: "VARCHAR(191) NULL", postgres: "varchar(191)" },
      { name: "bookedForName", mysql: "VARCHAR(191) NULL", postgres: "varchar(191)" },
    ];

    const existingRows = (await sequelize.query(
      postgres
        ? `SELECT column_name AS name FROM information_schema.columns
           WHERE table_schema = current_schema() AND table_name = 'sale'`
        : `SELECT COLUMN_NAME AS name FROM information_schema.columns
           WHERE table_schema = DATABASE() AND table_name = 'sale'`,
      { type: QueryTypes.SELECT },
    )) as Array<{ name: string }>;
    const existing = new Set(existingRows.map((r) => r.name.toLowerCase()));

    for (const column of columns) {
      if (existing.has(column.name.toLowerCase())) continue;
      await execAddColumnSafe(
        postgres
          ? `ALTER TABLE sale ADD COLUMN "${column.name}" ${column.postgres}`
          : `ALTER TABLE sale ADD COLUMN ${column.name} ${column.mysql}`,
      );
    }
  });
}
