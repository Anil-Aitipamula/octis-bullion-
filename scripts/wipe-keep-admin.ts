/**
 * Wipe all business data; keep ADMIN users, their auth accounts, and sessions
 * so the current admin login stays active.
 */
import "dotenv/config";
import mysql from "mysql2/promise";

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not set");

  const c = await mysql.createConnection(url);
  await c.query("SET FOREIGN_KEY_CHECKS = 0");

  const [admins] = await c.query("SELECT id FROM user WHERE role = 'ADMIN'");
  const adminIds = (admins as Array<{ id: string }>).map((r) => r.id);
  if (adminIds.length === 0) {
    throw new Error("No ADMIN users found — aborting wipe");
  }
  console.log("Keeping ADMIN users:", adminIds.join(", "));

  const keepTables = new Set(["user", "account", "session"]);
  const [tables] = await c.query("SHOW TABLES");
  const all = (tables as Array<Record<string, string>>).map(
    (r) => Object.values(r)[0],
  );

  for (const table of all) {
    if (keepTables.has(table)) continue;
    await c.query(`TRUNCATE TABLE \`${table}\``);
    console.log("Truncated", table);
  }

  const placeholders = adminIds.map(() => "?").join(",");
  await c.query(
    `DELETE FROM session WHERE userId NOT IN (${placeholders})`,
    adminIds,
  );
  await c.query(
    `DELETE FROM account WHERE userId NOT IN (${placeholders})`,
    adminIds,
  );
  await c.query(`DELETE FROM user WHERE id NOT IN (${placeholders})`, adminIds);

  const [sess] = await c.query(
    `SELECT COUNT(*) AS n FROM session WHERE userId IN (${placeholders})`,
    adminIds,
  );
  const [users] = await c.query("SELECT id, email, role FROM user");
  const [acct] = await c.query(
    `SELECT COUNT(*) AS n FROM account WHERE userId IN (${placeholders})`,
    adminIds,
  );

  await c.query("SET FOREIGN_KEY_CHECKS = 1");
  await c.end();

  console.log("Remaining users:", JSON.stringify(users));
  console.log(
    "Admin sessions kept:",
    (sess as Array<{ n: number }>)[0]?.n ?? 0,
  );
  console.log(
    "Admin accounts kept:",
    (acct as Array<{ n: number }>)[0]?.n ?? 0,
  );
  console.log("DONE — admin session preserved");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
