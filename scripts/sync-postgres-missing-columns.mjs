/**
 * Adds missing nullable/defaulted columns that exist on Sequelize models
 * but not yet in the hosted Postgres schema.
 */
import { Client } from "pg";
import { sequelize } from "../src/backend/db/sequelize.ts";
import "../src/backend/db/index.ts";

const client = new Client({
  connectionString: process.env.DATABASE_URL,
  ssl: { rejectUnauthorized: false },
});

function sqlType(attribute) {
  const key = String(attribute.type?.key || attribute.type?.constructor?.key || "").toUpperCase();
  if (key.includes("UUID") || key === "STRING") {
    const length = attribute.type?.options?.length || 191;
    return `varchar(${length})`;
  }
  if (key === "TEXT") return "text";
  if (key === "BOOLEAN") return "boolean";
  if (key === "INTEGER") return "integer";
  if (key === "BIGINT") return "bigint";
  if (key === "DATEONLY") return "date";
  if (key === "DATE") return "timestamp without time zone";
  if (key === "JSON" || key === "JSONB") return "jsonb";
  if (key === "DECIMAL" || key === "FLOAT" || key === "DOUBLE") {
    const precision = attribute.type?.options?.precision;
    const scale = attribute.type?.options?.scale;
    if (precision != null && scale != null) return `numeric(${precision},${scale})`;
    return "numeric";
  }
  if (key === "ENUM") return "varchar(64)";
  return null;
}

function defaultSql(attribute, typeSql) {
  if (attribute.defaultValue === undefined || attribute.defaultValue === null) return "";
  if (typeof attribute.defaultValue === "boolean") return ` DEFAULT ${attribute.defaultValue}`;
  if (typeof attribute.defaultValue === "number") return ` DEFAULT ${attribute.defaultValue}`;
  if (typeof attribute.defaultValue === "string") {
    if (typeSql.startsWith("numeric") || typeSql === "integer" || typeSql === "bigint") {
      return ` DEFAULT ${attribute.defaultValue}`;
    }
    return ` DEFAULT '${String(attribute.defaultValue).replace(/'/g, "''")}'`;
  }
  if (Array.isArray(attribute.defaultValue) || typeof attribute.defaultValue === "object") {
    if (typeSql === "jsonb") return ` DEFAULT '[]'::jsonb`;
  }
  return "";
}

await client.connect();
const models = Object.values(sequelize.models);
let added = 0;

for (const model of models) {
  const table = model.getTableName();
  const tableName = typeof table === "string" ? table : table.tableName;
  const existing = await client.query(
    `select column_name from information_schema.columns
     where table_schema = 'public' and table_name = $1`,
    [tableName],
  );
  if (existing.rowCount === 0) {
    console.log("SKIP missing table", tableName);
    continue;
  }
  const have = new Set(existing.rows.map((row) => row.column_name));
  for (const [name, attribute] of Object.entries(model.rawAttributes)) {
    const column = attribute.field || name;
    if (have.has(column)) continue;
    const typeSql = sqlType(attribute);
    if (!typeSql) {
      console.log("SKIP unsupported", tableName + "." + column, attribute.type?.key);
      continue;
    }
    const nullable = attribute.allowNull === false ? " NOT NULL" : "";
    const def = defaultSql(attribute, typeSql);
    // Prefer default when NOT NULL so existing rows stay valid.
    const nullPart = attribute.allowNull === false && !def ? "" : nullable;
    const sql = `ALTER TABLE "${tableName}" ADD COLUMN IF NOT EXISTS "${column}" ${typeSql}${def}${nullPart}`;
    try {
      await client.query(sql);
      console.log("ADD", tableName + "." + column);
      added += 1;
    } catch (error) {
      console.log("FAIL", tableName + "." + column, error.message);
    }
  }
}

console.log("DONE added=" + added);
await client.end();
await sequelize.close();
