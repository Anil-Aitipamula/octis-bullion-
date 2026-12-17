import crypto from "node:crypto";
import { QueryTypes } from "sequelize";
import { sequelize } from "./sequelize";
import { runEnsureSchemaOnce } from "./ensure-schema-lock";
import { normalizeItemNameLabel } from "@/shared/utils/item-name";

export { normalizeItemNameLabel };

async function seedItemNamesIfEmpty(postgres: boolean) {
  const countRows = (await sequelize.query(
    `SELECT COUNT(*) AS cnt FROM item_name`,
    { type: QueryTypes.SELECT },
  )) as Array<{ cnt: string | number }>;
  const existingCount = Number(countRows[0]?.cnt || 0);
  if (existingCount > 0) return;

  const queries = postgres
    ? [
        `SELECT DISTINCT "itemName" AS name FROM sale_item WHERE "itemName" IS NOT NULL`,
        `SELECT DISTINCT "itemName" AS name FROM purchase WHERE "itemName" IS NOT NULL`,
        `SELECT DISTINCT "itemName" AS name FROM exchange_item WHERE "itemName" IS NOT NULL`,
        `SELECT DISTINCT "itemName" AS name FROM refine_entry WHERE "itemName" IS NOT NULL`,
        `SELECT DISTINCT name AS name FROM metal_denomination WHERE name IS NOT NULL`,
      ]
    : [
        `SELECT DISTINCT itemName AS name FROM sale_item WHERE itemName IS NOT NULL`,
        `SELECT DISTINCT itemName AS name FROM purchase WHERE itemName IS NOT NULL`,
        `SELECT DISTINCT itemName AS name FROM exchange_item WHERE itemName IS NOT NULL`,
        `SELECT DISTINCT itemName AS name FROM refine_entry WHERE itemName IS NOT NULL`,
        `SELECT DISTINCT name AS name FROM metal_denomination WHERE name IS NOT NULL`,
      ];

  const seen = new Map<string, string>();
  for (const sql of queries) {
    try {
      const rows = (await sequelize.query(sql, { type: QueryTypes.SELECT })) as Array<{
        name: string | null;
      }>;
      for (const row of rows) {
        const clean = normalizeItemNameLabel(row.name);
        if (!clean) continue;
        const key = clean.toLowerCase();
        if (!seen.has(key)) seen.set(key, clean);
      }
    } catch {
      /* optional table may not exist yet during partial migration */
    }
  }

  for (const [normalizedName, name] of seen.entries()) {
    try {
      await sequelize.query(
        postgres
          ? `INSERT INTO item_name (id, name, "normalizedName", "isActive", "createdAt", "updatedAt")
             VALUES (:id, :name, :normalizedName, true, now(), now())
             ON CONFLICT ("normalizedName") DO NOTHING`
          : `INSERT IGNORE INTO item_name (id, name, normalizedName, isActive, createdAt, updatedAt)
             VALUES (:id, :name, :normalizedName, 1, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)`,
        {
          replacements: {
            id: crypto.randomUUID(),
            name,
            normalizedName,
          },
        },
      );
    } catch {
      /* ignore race/duplicate on seed */
    }
  }
}

export function ensureItemNameSchema(): Promise<void> {
  return runEnsureSchemaOnce("itemName_v1", async () => {
    const postgres = sequelize.getDialect() === "postgres";
    if (postgres) {
      await sequelize.query(`
        CREATE TABLE IF NOT EXISTS item_name (
          id varchar(191) PRIMARY KEY,
          name varchar(191) NOT NULL,
          "normalizedName" varchar(191) NOT NULL UNIQUE,
          "isActive" boolean NOT NULL DEFAULT true,
          "createdById" varchar(191),
          "createdAt" timestamptz NOT NULL DEFAULT now(),
          "updatedAt" timestamptz NOT NULL DEFAULT now()
        );
        CREATE INDEX IF NOT EXISTS idx_item_name_active_name ON item_name ("isActive", name);
      `);
    } else {
      await sequelize.query(`
        CREATE TABLE IF NOT EXISTS item_name (
          id VARCHAR(191) NOT NULL PRIMARY KEY,
          name VARCHAR(191) NOT NULL,
          normalizedName VARCHAR(191) NOT NULL UNIQUE,
          isActive TINYINT(1) NOT NULL DEFAULT 1,
          createdById VARCHAR(191) NULL,
          createdAt DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
          updatedAt DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
          INDEX idx_item_name_active_name (isActive, name)
        )
      `);
    }

    await seedItemNamesIfEmpty(postgres);
  });
}
