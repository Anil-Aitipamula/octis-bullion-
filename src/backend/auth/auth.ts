import { betterAuth } from "better-auth";
import mysql from "mysql2/promise";
import pg from "pg";
import { authPoolMax, isPostgresUrl, postgresSsl, runtimeDatabaseUrl } from "@/backend/db/connection";

const appUrl =
  process.env.NEXT_PUBLIC_APP_URL ||
  process.env.BETTER_AUTH_URL ||
  (process.env.VERCEL_PROJECT_PRODUCTION_URL
    ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`
    : process.env.VERCEL_URL
    ? `https://${process.env.VERCEL_URL}`
    : "http://localhost:3000");

type AuthDatabase = ReturnType<typeof mysql.createPool> | pg.Pool;

const globalForAuth = globalThis as unknown as {
  bullionAuthDb?: AuthDatabase;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  bullionAuth?: any;
};

function createAuthDatabase(): AuthDatabase {
  const databaseUrl = runtimeDatabaseUrl();
  if (isPostgresUrl(databaseUrl)) {
    return new pg.Pool({
      connectionString: databaseUrl,
      max: authPoolMax(),
      idleTimeoutMillis: process.env.VERCEL ? 1000 : 10000,
      ssl: postgresSsl(databaseUrl),
    });
  }
  return mysql.createPool({
    host: process.env.MYSQL_HOST || "127.0.0.1",
    port: Number(process.env.MYSQL_PORT || 3306),
    user: process.env.MYSQL_USER || "root",
    password: process.env.MYSQL_PASSWORD || "",
    database: process.env.MYSQL_DATABASE || "bullion_db",
    waitForConnections: true,
    connectionLimit: authPoolMax(),
    queueLimit: 0,
    idleTimeout: 10000,
    maxIdle: 1,
  });
}

function getAuthDatabase() {
  if (!globalForAuth.bullionAuthDb) {
    globalForAuth.bullionAuthDb = createAuthDatabase();
  }
  return globalForAuth.bullionAuthDb;
}

function createAuth() {
  return betterAuth({
    database: getAuthDatabase(),
    secret:
      process.env.BETTER_AUTH_SECRET ||
      (process.env.NODE_ENV === "production"
        ? undefined
        : "bullion-secure-random-secret-key-32-chars-long-12345"),
    baseURL: appUrl,
    trustedOrigins: [
      appUrl,
      process.env.NEXT_PUBLIC_APP_URL,
      process.env.BETTER_AUTH_URL,
      ...(process.env.VERCEL_PROJECT_PRODUCTION_URL
        ? [`https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`]
        : []),
      ...(process.env.VERCEL_URL ? [`https://${process.env.VERCEL_URL}`] : []),
      "http://localhost:3000",
      "http://127.0.0.1:3000",
      "http://localhost:3001",
      "http://127.0.0.1:3001",
    ].filter(Boolean) as string[],
    emailAndPassword: {
      enabled: true,
      requireEmailVerification: false,
    },
    session: {
      expiresIn: 60 * 60 * 24 * 7, // 7 days
      updateAge: 60 * 60 * 24, // refresh if 1 day old
    },
    user: {
      additionalFields: {
        role: {
          type: "string",
          required: false,
          defaultValue: "STAFF",
          input: false, // managed server-side only
        },
        isActive: {
          type: "boolean",
          required: false,
          defaultValue: true,
          input: false,
        },
      },
    },
  });
}

export const auth = globalForAuth.bullionAuth ?? createAuth();
globalForAuth.bullionAuth = auth;

export type Session = typeof auth.$Infer.Session;
