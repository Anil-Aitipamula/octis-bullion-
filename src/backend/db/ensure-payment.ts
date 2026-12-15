import { QueryTypes } from "sequelize";
import { sequelize } from "./sequelize";
import { execAddColumnSafe, runEnsureSchemaOnce } from "./ensure-schema-lock";

/** Ensure payment voucherKind / expense columns (MySQL + Postgres). */
export function ensurePaymentSchema() {
  return runEnsureSchemaOnce("payment", async () => {
    const dialect = sequelize.getDialect();
    if (dialect === "postgres") {
      const columns = await sequelize.query<{ name: string; nullable: string }>(
        `SELECT column_name AS name, is_nullable AS nullable
         FROM information_schema.columns
         WHERE table_schema = current_schema() AND table_name = 'payment'`,
        { type: QueryTypes.SELECT },
      );
      const columnsByName = new Map(columns.map((column) => [column.name, column]));
      const changes: string[] = [];
      if (!columnsByName.has("voucher_kind")) {
        changes.push("ADD COLUMN IF NOT EXISTS voucher_kind varchar(32) NOT NULL DEFAULT 'PARTY'");
      }
      if (!columnsByName.has("expense_category")) {
        changes.push("ADD COLUMN IF NOT EXISTS expense_category varchar(64)");
      }
      if (!columnsByName.has("expense_subcategory")) {
        changes.push("ADD COLUMN IF NOT EXISTS expense_subcategory varchar(128)");
      }
      if (columnsByName.get("counterparty_id")?.nullable === "NO") {
        changes.push("ALTER COLUMN counterparty_id DROP NOT NULL");
      }
      if (changes.length > 0) {
        await sequelize.query(`ALTER TABLE payment ${changes.join(", ")}`);
      }
      return;
    }

    const cols = (await sequelize.query(
      `SELECT COLUMN_NAME AS name, IS_NULLABLE AS nullable FROM information_schema.COLUMNS
       WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'payment'`,
      { type: QueryTypes.SELECT },
    )) as Array<{ name: string; nullable?: string }>;
    const names = new Set(cols.map((c) => c.name));
    if (!names.has("voucher_kind") && !names.has("voucherKind")) {
      await execAddColumnSafe(
        `ALTER TABLE payment ADD COLUMN voucher_kind VARCHAR(32) NOT NULL DEFAULT 'PARTY'`,
      );
    }
    if (!names.has("expense_category") && !names.has("expenseCategory")) {
      await execAddColumnSafe(`ALTER TABLE payment ADD COLUMN expense_category VARCHAR(64) NULL`);
    }
    if (!names.has("expense_subcategory") && !names.has("expenseSubcategory")) {
      await execAddColumnSafe(`ALTER TABLE payment ADD COLUMN expense_subcategory VARCHAR(128) NULL`);
    }
    const counterpartyCol = cols.find(
      (c) => c.name === "counterparty_id" || c.name === "counterpartyId",
    );
    if (counterpartyCol?.nullable === "NO") {
      await sequelize
        .query(`ALTER TABLE payment MODIFY counterparty_id VARCHAR(191) NULL`)
        .catch(() => undefined);
    }
  });
}
