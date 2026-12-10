import { QueryTypes } from "sequelize";
import { sequelize } from "./sequelize";

/** Run once per process — avoid ALTER round-trips on every dashboard/payment load. */
let ensurePromise: Promise<void> | null = null;

/** Ensure payment voucherKind / expense columns (MySQL + Postgres). */
export async function ensurePaymentSchema() {
  if (ensurePromise) return ensurePromise;
  ensurePromise = (async () => {
    const dialect = sequelize.getDialect();
    if (dialect === "postgres") {
      await sequelize.query(`
        ALTER TABLE payment ADD COLUMN IF NOT EXISTS voucher_kind varchar(32) DEFAULT 'PARTY';
        ALTER TABLE payment ADD COLUMN IF NOT EXISTS expense_category varchar(64);
        ALTER TABLE payment ADD COLUMN IF NOT EXISTS expense_subcategory varchar(128);
        ALTER TABLE payment ALTER COLUMN counterparty_id DROP NOT NULL;
      `);
      return;
    }

    const cols = (await sequelize.query(
      `SELECT COLUMN_NAME AS name FROM information_schema.COLUMNS
       WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'payment'`,
      { type: QueryTypes.SELECT },
    )) as Array<{ name: string }>;
    const names = new Set(cols.map((c) => c.name));
    if (!names.has("voucher_kind") && !names.has("voucherKind")) {
      await sequelize.query(
        `ALTER TABLE payment ADD COLUMN voucher_kind VARCHAR(32) NOT NULL DEFAULT 'PARTY'`,
      );
    }
    if (!names.has("expense_category") && !names.has("expenseCategory")) {
      await sequelize.query(`ALTER TABLE payment ADD COLUMN expense_category VARCHAR(64) NULL`);
    }
    if (!names.has("expense_subcategory") && !names.has("expenseSubcategory")) {
      await sequelize.query(`ALTER TABLE payment ADD COLUMN expense_subcategory VARCHAR(128) NULL`);
    }
    await sequelize
      .query(`ALTER TABLE payment MODIFY counterparty_id VARCHAR(191) NULL`)
      .catch(() => undefined);
  })().catch((err) => {
    ensurePromise = null;
    throw err;
  });
  return ensurePromise;
}
