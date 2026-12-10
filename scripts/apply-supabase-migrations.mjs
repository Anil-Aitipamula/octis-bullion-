import fs from "node:fs";
import path from "node:path";
import { Client } from "pg";

const url = process.env.DATABASE_URL;
if (!url?.startsWith("postgres")) {
  console.error("Set DATABASE_URL to a postgresql:// connection string");
  process.exit(1);
}

const dir = path.join(process.cwd(), "supabase", "migrations");
/** Ordered apply list (not pure filename sort — e.g. 20260301 runs after Dec exchange charges). */
const files = [
  "20261123120000_initial_schema.sql",
  "20261123120100_row_level_security.sql",
  "20261123120200_private_storage.sql",
  "20261124110000_exchange_item_phase3.sql",
  "20261124120000_refine_phase4.sql",
  "20261124130000_bank_accounts_phase5.sql",
  "20261124140000_rate_block_partial_fulfilment.sql",
  "20261124141000_rate_block_fulfillment_history.sql",
  "20261124142000_rate_block_fulfillment_reversal.sql",
  "20261124150000_loan_and_stock_closing.sql",
  "20261124160000_sale_item_commercial.sql",
  "20261130120000_operational_fields.sql",
  "20261130143000_workflow_history.sql",
  "20261201130000_exchange_item_charges.sql",
  "20260301120000_exchange_settlement_bank.sql",
  "20261202120000_counterparty_extra_fields.sql",
  "20261202130000_refine_source.sql",
  "20261202140000_purchase_sale_fulfillment.sql",
  "20261202150000_schema_drift_fix.sql",
  "20261203120000_purchase_making_charge.sql",
  "20261204120000_item_denomination_fields.sql",
  "20261205120000_gst_discount_fields.sql",
  "20261210120000_operational_event_sortkey.sql",
  "20261210140000_payment_voucher_kinds.sql",
];

const onDisk = fs
  .readdirSync(dir)
  .filter((name) => name.endsWith(".sql"))
  .sort();
const missingFromList = onDisk.filter((name) => !files.includes(name));
const missingFromDisk = files.filter((name) => !onDisk.includes(name));
if (missingFromDisk.length) {
  console.error("Migration files listed but not on disk:", missingFromDisk.join(", "));
  process.exit(1);
}
if (missingFromList.length) {
  console.error(
    "SQL files in supabase/migrations not listed in apply order:",
    missingFromList.join(", "),
  );
  process.exit(1);
}

const client = new Client({
  connectionString: url,
  ssl: { rejectUnauthorized: false },
});

await client.connect();
await client.query(
  "create table if not exists _bullion_migrations (id text primary key, applied_at timestamptz default now())",
);

for (const file of files) {
  const done = await client.query("select 1 from _bullion_migrations where id = $1", [file]);
  if (done.rowCount) {
    console.log("SKIP", file);
    continue;
  }
  const sql = fs.readFileSync(path.join(dir, file), "utf8");
  process.stdout.write(`APPLY ${file} ... `);
  try {
    await client.query("begin");
    await client.query(sql);
    await client.query("insert into _bullion_migrations(id) values ($1)", [file]);
    await client.query("commit");
    console.log("OK");
  } catch (error) {
    await client.query("rollback");
    console.log("FAIL");
    console.error(error.message);
    await client.end();
    process.exit(1);
  }
}

await client.end();
console.log("ALL MIGRATIONS DONE");
