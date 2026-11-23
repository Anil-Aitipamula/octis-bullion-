import fs from "node:fs";
import path from "node:path";
import mysql from "mysql2/promise";

const sourceUrl = process.env.SOURCE_DATABASE_URL;
if (!sourceUrl) {
  throw new Error("SOURCE_DATABASE_URL is required.");
}
const sourceName = new URL(sourceUrl).pathname.replace(/^\//, "");
if (sourceName !== "bullion_db") {
  throw new Error(`Schema export must read bullion_db. Refusing ${sourceName}.`);
}

const connection = await mysql.createConnection(sourceUrl);
const [columns] = await connection.query(
  `SELECT TABLE_NAME AS tableName, COLUMN_NAME AS columnName, DATA_TYPE AS dataType,
          COLUMN_TYPE AS columnType, IS_NULLABLE AS isNullable, COLUMN_DEFAULT AS columnDefault,
          CHARACTER_MAXIMUM_LENGTH AS charLength, NUMERIC_PRECISION AS numericPrecision,
          NUMERIC_SCALE AS numericScale, COLUMN_KEY AS columnKey
   FROM information_schema.COLUMNS
   WHERE TABLE_SCHEMA = ?
   ORDER BY TABLE_NAME, ORDINAL_POSITION`,
  [sourceName]
);
const [indexes] = await connection.query(
  `SELECT TABLE_NAME AS tableName, INDEX_NAME AS indexName, NON_UNIQUE AS nonUnique,
          SEQ_IN_INDEX AS seq, COLUMN_NAME AS columnName
   FROM information_schema.STATISTICS
   WHERE TABLE_SCHEMA = ? AND INDEX_NAME <> 'PRIMARY'
   ORDER BY TABLE_NAME, INDEX_NAME, SEQ_IN_INDEX`,
  [sourceName]
);
const [foreignKeys] = await connection.query(
  `SELECT k.TABLE_NAME AS tableName, k.CONSTRAINT_NAME AS constraintName,
          k.COLUMN_NAME AS columnName, k.REFERENCED_TABLE_NAME AS referencedTable,
          k.REFERENCED_COLUMN_NAME AS referencedColumn, k.ORDINAL_POSITION AS seq,
          r.UPDATE_RULE AS updateRule, r.DELETE_RULE AS deleteRule
   FROM information_schema.KEY_COLUMN_USAGE k
   JOIN information_schema.REFERENTIAL_CONSTRAINTS r
     ON r.CONSTRAINT_SCHEMA = k.CONSTRAINT_SCHEMA
    AND r.CONSTRAINT_NAME = k.CONSTRAINT_NAME
    AND r.TABLE_NAME = k.TABLE_NAME
   WHERE k.TABLE_SCHEMA = ? AND k.REFERENCED_TABLE_NAME IS NOT NULL
   ORDER BY k.TABLE_NAME, k.CONSTRAINT_NAME, k.ORDINAL_POSITION`,
  [sourceName]
);
await connection.end();

function quote(identifier) {
  return `"${String(identifier).replace(/"/g, '""')}"`;
}

function pgEnumName(table, column) {
  const raw = `enum_${table}_${column}`.toLowerCase();
  return raw.length <= 63 ? raw : raw.slice(0, 63);
}

function mapColumn(column) {
  if (column.dataType === "tinyint" && column.columnType === "tinyint(1)") {
    return { pgType: "boolean", enumName: null };
  }
  if (column.dataType === "enum") {
    const labels = [...column.columnType.matchAll(/'((?:[^'\\]|\\.)*)'/g)].map((match) =>
      match[1].replace(/\\'/g, "'").replace(/\\\\/g, "\\")
    );
    return { pgType: quote(pgEnumName(column.tableName, column.columnName)), enumName: pgEnumName(column.tableName, column.columnName), labels };
  }
  if (column.dataType === "varchar") return { pgType: `varchar(${column.charLength})`, enumName: null };
  if (column.dataType === "decimal") {
    return { pgType: `numeric(${column.numericPrecision},${column.numericScale})`, enumName: null };
  }
  if (column.dataType === "int") return { pgType: "integer", enumName: null };
  if (column.dataType === "bigint") return { pgType: "bigint", enumName: null };
  if (column.dataType === "datetime" || column.dataType === "timestamp") {
    return { pgType: "timestamp without time zone", enumName: null };
  }
  if (column.dataType === "date") return { pgType: "date", enumName: null };
  if (column.dataType === "json") return { pgType: "jsonb", enumName: null };
  if (column.dataType === "text" || column.dataType === "mediumtext" || column.dataType === "longtext") {
    return { pgType: "text", enumName: null };
  }
  throw new Error(`Unmapped MySQL type ${column.columnType} on ${column.tableName}.${column.columnName}`);
}

function defaultSql(column, mapped) {
  if (column.columnDefault === null || column.columnDefault === undefined) return "";
  const value = String(column.columnDefault);
  if (value.toUpperCase() === "NULL") return "";
  if (value.toLowerCase().includes("current_timestamp")) return " DEFAULT CURRENT_TIMESTAMP";
  if (mapped.pgType === "boolean") {
    return value === "1" || value.toLowerCase() === "true" ? " DEFAULT true" : " DEFAULT false";
  }
  if (mapped.enumName || mapped.pgType.startsWith("varchar") || mapped.pgType === "text") {
    const literal = value.replace(/^'+|'+$/g, "").replace(/'/g, "''");
    return ` DEFAULT '${literal}'`;
  }
  if (/^-?\d+(\.\d+)?$/.test(value)) return ` DEFAULT ${value}`;
  return "";
}

const tables = [...new Set(columns.map((column) => column.tableName))];
const enums = [];
const mapping = [];
const tableSql = [];

for (const column of columns) {
  const mapped = mapColumn(column);
  if (mapped.enumName) {
    enums.push({ name: mapped.enumName, labels: mapped.labels, table: column.tableName, column: column.columnName });
  }
  mapping.push({
    table: column.tableName,
    column: column.columnName,
    mysql: column.columnType,
    postgres: mapped.enumName ? `enum ${mapped.enumName}` : mapped.pgType,
    nullable: column.isNullable === "YES",
  });
}

for (const table of tables) {
  const defs = columns
    .filter((column) => column.tableName === table)
    .map((column) => {
      const mapped = mapColumn(column);
      const nullable = column.isNullable === "YES" ? "" : " NOT NULL";
      const primary = column.columnKey === "PRI" ? " PRIMARY KEY" : "";
      return `  ${quote(column.columnName)} ${mapped.pgType}${primary}${nullable}${defaultSql(column, mapped)}`;
    });
  tableSql.push(`CREATE TABLE IF NOT EXISTS ${quote(table)} (\n${defs.join(",\n")}\n);`);
}

const indexGroups = new Map();
for (const index of indexes) {
  const key = `${index.tableName}.${index.indexName}`;
  if (!indexGroups.has(key)) {
    indexGroups.set(key, { ...index, columns: [] });
  }
  indexGroups.get(key).columns.push(index.columnName);
}
const indexSql = [...indexGroups.values()].map((index) => {
  const unique = Number(index.nonUnique) === 0 ? "UNIQUE " : "";
  const columnsSql = index.columns.map(quote).join(", ");
  const indexName = `${index.tableName}_${index.indexName}`.slice(0, 63);
  return `CREATE ${unique}INDEX IF NOT EXISTS ${quote(indexName)} ON ${quote(index.tableName)} (${columnsSql});`;
});

const fkGroups = new Map();
for (const key of foreignKeys) {
  if (!fkGroups.has(key.constraintName)) fkGroups.set(key.constraintName, { ...key, columns: [], referenced: [] });
  const group = fkGroups.get(key.constraintName);
  group.columns.push(key.columnName);
  group.referenced.push(key.referencedColumn);
}
const fkSql = [...fkGroups.values()].map((key) => {
  const statement = `ALTER TABLE ${quote(key.tableName)} ADD CONSTRAINT ${quote(key.constraintName)} FOREIGN KEY (${key.columns.map(quote).join(", ")}) REFERENCES ${quote(key.referencedTable)} (${key.referenced.map(quote).join(", ")}) ON UPDATE ${key.updateRule} ON DELETE ${key.deleteRule}`;
  return `DO $$ BEGIN
  ${statement};
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;`;
});

const enumSql = enums.map((item) => {
  const labels = item.labels.map((label) => `'${label.replace(/'/g, "''")}'`).join(", ");
  return `DO $$ BEGIN
  CREATE TYPE ${quote(item.name)} AS ENUM (${labels});
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;`;
});

const schema = `-- Generated from bullion_db. Do not apply to bullion_test_db.
-- Wall-clock timestamps stay "timestamp without time zone" so MariaDB DATETIME values are not shifted.
-- Primary keys stay varchar. They are not converted to uuid.
-- Apply with the direct Supabase connection, then load data with scripts/migrate-mysql-to-postgres.ts.
-- This file does not copy rows.

${enumSql.join("\n\n")}

${tableSql.join("\n\n")}

${indexSql.join("\n")}

${fkSql.join("\n")}
`;

const rls = `-- Deny browser and Data API access. The Next.js server connects as the table owner,
-- which bypasses row level security. No policy grants anon or authenticated access.
${tables
  .map(
    (table) => `ALTER TABLE ${quote(table)} ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE ${quote(table)} FROM anon, authenticated;`
  )
  .join("\n")}
`;

const storage = `-- Private document bucket. There are no uploaded files to migrate.
-- No client policy is created, so anon and authenticated users cannot read or write objects.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.schemata WHERE schema_name = 'storage') THEN
    INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
    VALUES (
      'party-documents',
      'party-documents',
      false,
      10485760,
      ARRAY['application/pdf', 'image/jpeg', 'image/png']::text[]
    )
    ON CONFLICT (id) DO NOTHING;
  END IF;
END $$;
`;

const root = process.cwd();
const migrationDir = path.join(root, "supabase", "migrations");
fs.mkdirSync(migrationDir, { recursive: true });
fs.writeFileSync(path.join(migrationDir, "20261123120000_initial_schema.sql"), schema);
fs.writeFileSync(path.join(migrationDir, "20261123120100_row_level_security.sql"), rls);
fs.writeFileSync(path.join(migrationDir, "20261123120200_private_storage.sql"), storage);
fs.mkdirSync(path.join(root, "scripts"), { recursive: true });
fs.writeFileSync(
  path.join(root, "scripts", "mysql-postgres-column-map.json"),
  JSON.stringify({ source: "bullion_db", tables: tables.length, columns: mapping, foreignKeys: [...fkGroups.values()].map((key) => ({ table: key.tableName, constraint: key.constraintName, columns: key.columns, references: key.referencedTable })) }, null, 2)
);
console.log(`Exported ${tables.length} tables and ${mapping.length} columns.`);
