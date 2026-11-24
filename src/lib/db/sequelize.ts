import { Sequelize, Transaction } from "sequelize";
import mysql2 from "mysql2";
import pg from "pg";
import { databaseNameFromUrl, isPostgresUrl, poolMax, postgresSsl, runtimeDatabaseUrl } from "./connection";

const globalForSequelize = globalThis as unknown as {
  sequelize: Sequelize | undefined;
};

function assertTestDatabaseIsIsolated() {
  if (!process.env.VITEST) return;
  const name = databaseNameFromUrl();
  if (name !== "bullion_test_db") {
    throw new Error(
      `Refusing to run Vitest against ${name || "(none)"}. Tests must use bullion_test_db.`
    );
  }
}

function createSequelizeInstance(): Sequelize {
  assertTestDatabaseIsIsolated();
  const databaseUrl = runtimeDatabaseUrl();

  if (databaseUrl && isPostgresUrl(databaseUrl)) {
    const ssl = postgresSsl(databaseUrl);
    return new Sequelize(databaseUrl, {
      dialect: "postgres",
      dialectModule: pg,
      pool: {
        max: poolMax(),
        min: 0,
        acquire: 30000,
        idle: process.env.VERCEL ? 1000 : 10000,
        evict: process.env.VERCEL ? 1000 : 10000,
      },
      dialectOptions: ssl ? { ssl } : {},
      logging: process.env.DEBUG === "true" ? console.log : false,
    });
  }

  if (databaseUrl && databaseUrl.startsWith("mysql")) {
    return new Sequelize(databaseUrl, {
      dialect: "mysql",
      dialectModule: mysql2,
      pool: {
        max: poolMax(),
        min: 0,
        acquire: 30000,
        idle: 10000,
        evict: 10000,
      },
      dialectOptions: {
        decimalNumbers: true,
      },
      logging: process.env.DEBUG === "true" ? console.log : false,
    });
  }

  return new Sequelize(
    process.env.MYSQL_DATABASE || "bullion_db",
    process.env.MYSQL_USER || "root",
    process.env.MYSQL_PASSWORD || "",
    {
      host: process.env.MYSQL_HOST || "127.0.0.1",
      port: Number(process.env.MYSQL_PORT || 3306),
      dialect: "mysql",
      dialectModule: mysql2,
      pool: {
        max: poolMax(),
        min: 0,
        acquire: 30000,
        idle: 10000,
        evict: 10000,
      },
      dialectOptions: {
        decimalNumbers: true,
      },
      logging: process.env.DEBUG === "true" ? console.log : false,
    }
  );
}

export const sequelize =
  globalForSequelize.sequelize ?? createSequelizeInstance();

globalForSequelize.sequelize = sequelize;

/**
 * Managed transaction helper with row locking and deadlock retry
 */
export async function runTransaction<T>(
  callback: (transaction: Transaction) => Promise<T>,
  isolationLevel: Transaction.ISOLATION_LEVELS = Transaction.ISOLATION_LEVELS.REPEATABLE_READ,
  maxAttempts = 3
): Promise<T> {
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      return await sequelize.transaction(
        {
          isolationLevel,
        },
        async (t) => {
          return await callback(t);
        }
      );
    } catch (err: unknown) {
      const errorMsg = String(err);
      const isLockConflict =
        errorMsg.includes("Deadlock") ||
        errorMsg.includes("Lock wait timeout") ||
        errorMsg.includes("ER_LOCK_DEADLOCK");

      if (!isLockConflict || attempt === maxAttempts) {
        throw err;
      }
    }
  }
  throw new Error("Transaction failed after maximum retry attempts");
}
