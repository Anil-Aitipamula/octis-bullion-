import mysql from "mysql2/promise";
import pg from "pg";
import map from "./mysql-postgres-column-map.json";

const APPROVAL = "bullion_db-to-supabase";

export function databaseName(url: string) {
  return new URL(url).pathname.replace(/^\//, "").split("?")[0];
}

export function migrationDecision(input: {
  sourceUrl?: string;
  targetUrl?: string;
  execute: boolean;
  approval?: string;
}): { ok: true } | { ok: false; reason: string } {
  if (!input.sourceUrl) return { ok: false, reason: "SOURCE_DATABASE_URL is required." };
  let source = "";
  try {
    source = databaseName(input.sourceUrl);
  } catch {
    return { ok: false, reason: "SOURCE_DATABASE_URL is not a valid URL." };
  }
  if (source !== "bullion_db") {
    return { ok: false, reason: `Refusing source database ${source || "(none)"}.` };
  }
  if (input.targetUrl) {
    let target = "";
    try {
      target = databaseName(input.targetUrl);
    } catch {
      return { ok: false, reason: "TARGET_DATABASE_URL is not a valid URL." };
    }
    if (target === "bullion_test_db" || target === "bullion_db") {
      return { ok: false, reason: `Refusing target database ${target}.` };
    }
    if (!input.targetUrl.startsWith("postgres://") && !input.targetUrl.startsWith("postgresql://")) {
      return { ok: false, reason: "Target must be PostgreSQL." };
    }
  }
  if (input.execute && input.approval !== APPROVAL) {
    return { ok: false, reason: `Execution requires MIGRATE_APPROVED=${APPROVAL}.` };
  }
  if (input.execute && !input.targetUrl) {
    return { ok: false, reason: "TARGET_DATABASE_URL is required to execute." };
  }
  return { ok: true };
}

function quote(identifier: string) {
  return `"${identifier.replace(/"/g, '""')}"`;
}

function orderedTables() {
  const incoming = new Map<string, number>();
  const edges = new Map<string, string[]>();
  const names = [...new Set(map.columns.map((column) => column.table))];
  for (const name of names) {
    incoming.set(name, 0);
    edges.set(name, []);
  }
  for (const key of map.foreignKeys) {
    if (key.references === key.table) continue;
    edges.get(key.references)?.push(key.table);
    incoming.set(key.table, (incoming.get(key.table) || 0) + 1);
  }
  const ready = names.filter((name) => incoming.get(name) === 0);
  const ordered: string[] = [];
  while (ready.length > 0) {
    const name = ready.shift()!;
    ordered.push(name);
    for (const next of edges.get(name) || []) {
      incoming.set(next, (incoming.get(next) || 1) - 1);
      if (incoming.get(next) === 0) ready.push(next);
    }
  }
  for (const name of names) {
    if (!ordered.includes(name)) ordered.push(name);
  }
  return ordered;
}

async function sourceReport(connection: mysql.Connection) {
  const counts: Record<string, number> = {};
  for (const table of orderedTables()) {
    const [rows] = await connection.query(`SELECT COUNT(*) AS n FROM \`${table}\``);
    counts[table] = Number((rows as Array<{ n: number }>)[0].n);
  }
  const [balances] = await connection.query(
    `SELECT m.code AS code, SUM(sm.weightGrams) AS grams
     FROM stock_movement sm JOIN metal m ON m.id = sm.metalId
     GROUP BY m.code`
  );
  const [opening] = await connection.query(
    `SELECT id, weightGrams FROM opening_stock WHERE id = '2bc9d7ac-14b4-465a-be42-447e48de9a8e'`
  );
  const [movement] = await connection.query(
    `SELECT id, weightGrams, openingStockId FROM stock_movement WHERE id = '0d7783dc-c64f-4c94-bcf3-187e5d5b0e13'`
  );
  const [receipt] = await connection.query(
    `SELECT payment_number, status, amount FROM payment WHERE payment_number = 'REC-20261123-0001'`
  );
  return { counts, balances, opening, movement, receipt };
}

async function main() {
  const decision = migrationDecision({
    sourceUrl: process.env.SOURCE_DATABASE_URL,
    targetUrl: process.env.TARGET_DATABASE_URL,
    execute: process.argv.includes("--execute"),
    approval: process.env.MIGRATE_APPROVED,
  });
  if (!decision.ok) {
    console.error(decision.reason);
    process.exit(1);
  }

  const source = await mysql.createConnection({
    uri: process.env.SOURCE_DATABASE_URL,
    dateStrings: true,
  });
  const report = await sourceReport(source);
  console.log(JSON.stringify({ mode: process.argv.includes("--execute") ? "execute" : "dry-run", source: report }, null, 2));

  if (!process.argv.includes("--execute")) {
    await source.end();
    console.log("Dry run only. No target rows were written.");
    return;
  }

  const target = new pg.Client({
    connectionString: process.env.TARGET_DATABASE_URL,
    ssl: String(process.env.TARGET_DATABASE_URL).includes("supabase")
      ? { rejectUnauthorized: false }
      : undefined,
  });
  await target.connect();
  const booleanColumns = new Set(
    map.columns.filter((column) => column.postgres === "boolean").map((column) => `${column.table}.${column.column}`)
  );
  const jsonColumns = new Set(
    map.columns.filter((column) => column.postgres === "jsonb").map((column) => `${column.table}.${column.column}`)
  );

  try {
    await target.query("BEGIN");
    await target.query("SET session_replication_role = replica");
    for (const table of orderedTables()) {
      const columns = map.columns.filter((column) => column.table === table).map((column) => column.column);
      const [rows] = await source.query(`SELECT * FROM \`${table}\``);
      for (const row of rows as Array<Record<string, unknown>>) {
        const values = columns.map((column) => {
          const value = row[column];
          if (value === undefined) return null;
          if (booleanColumns.has(`${table}.${column}`)) {
            if (value === null) return null;
            return value === true || value === 1 || value === "1";
          }
          if (jsonColumns.has(`${table}.${column}`)) {
            if (value === null || value === undefined) return null;
            return typeof value === "string" ? value : JSON.stringify(value);
          }
          return value;
        });
        const placeholders = columns.map((_, index) => `$${index + 1}`).join(", ");
        await target.query(
          `INSERT INTO ${quote(table)} (${columns.map(quote).join(", ")}) VALUES (${placeholders}) ON CONFLICT ("id") DO NOTHING`,
          values
        );
      }
    }
    const targetCounts: Record<string, number> = {};
    for (const table of orderedTables()) {
      const result = await target.query(`SELECT COUNT(*)::int AS n FROM ${quote(table)}`);
      targetCounts[table] = result.rows[0].n;
      if (targetCounts[table] !== report.counts[table]) {
        throw new Error(`${table} count ${targetCounts[table]} does not match source ${report.counts[table]}`);
      }
    }
    await target.query("COMMIT");
    console.log(JSON.stringify({ target: targetCounts }, null, 2));
  } catch (error) {
    await target.query("ROLLBACK");
    throw error;
  } finally {
    await target.end();
    await source.end();
  }
}

const entry = process.argv[1]?.replace(/\\/g, "/");
if (entry?.endsWith("scripts/migrate-mysql-to-postgres.ts")) {
  main().catch((error) => {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
  });
}
