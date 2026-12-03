import "dotenv/config";
import mysql from "mysql2/promise";
import { buildTestDatabaseUrl, TEST_DATABASE } from "./test-database-url";

process.env.DATABASE_URL = buildTestDatabaseUrl();
process.env.MYSQL_DATABASE = TEST_DATABASE;

function databaseName(url: string | undefined): string {
  if (!url) return "";
  const parsed = new URL(url);
  return parsed.pathname.replace(/^\//, "").split("?")[0];
}

export async function setup() {
  const url = process.env.DATABASE_URL;
  const name = databaseName(url);
  if (name !== TEST_DATABASE) {
    throw new Error(
      `Vitest must use ${TEST_DATABASE}. Refusing database "${name || "(none)"}".`
    );
  }

  const connection = await mysql.createConnection(url!);
  try {
    const [rows] = await connection.query("SELECT DATABASE() AS db");
    const current = (rows as Array<{ db: string }>)[0]?.db;
    if (current !== TEST_DATABASE) {
      throw new Error(`Connected to ${current}, not ${TEST_DATABASE}.`);
    }
    const [tables] = await connection.query("SHOW TABLES LIKE 'metal'");
    if ((tables as unknown[]).length === 0) {
      throw new Error(
        `${TEST_DATABASE} has no metal table. Create it from the shop schema without copying shop transactions.`
      );
    }
    const [payment] = await connection.query("SHOW TABLES LIKE 'payment'");
    if ((payment as unknown[]).length > 0) {
      const [cheque] = await connection.query(
        "SELECT 1 AS ok FROM information_schema.columns WHERE table_schema = DATABASE() AND table_name = 'payment' AND column_name = 'cheque_status'"
      );
      if ((cheque as unknown[]).length === 0) {
        await connection.query("ALTER TABLE payment ADD COLUMN cheque_status VARCHAR(40) NULL");
      }
    }
  } finally {
    await connection.end();
  }
}
