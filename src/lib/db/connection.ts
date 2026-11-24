import { SUPABASE_ROOT_CA } from "./supabase-root-ca";

export function databaseUrl() {
  return process.env.DATABASE_URL || "";
}

// Vercel creates many short-lived instances. Supabase's session pooler reserves
// a database connection per instance; transaction mode shares them per query.
export function runtimeDatabaseUrl(url = databaseUrl()) {
  if (!process.env.VERCEL || !isPostgresUrl(url)) return url;
  try {
    const parsed = new URL(url);
    if (parsed.hostname.endsWith(".pooler.supabase.com") && parsed.port === "5432") {
      parsed.port = "6543";
      return parsed.toString();
    }
  } catch {
    // Let the database driver report an invalid connection string.
  }
  return url;
}

export function databaseNameFromUrl(url = databaseUrl()): string {
  if (!url) return process.env.MYSQL_DATABASE || "bullion_db";
  try {
    return new URL(url).pathname.replace(/^\//, "").split("?")[0];
  } catch {
    return "";
  }
}

export function isPostgresUrl(url = databaseUrl()) {
  return url.startsWith("postgres://") || url.startsWith("postgresql://");
}

export function poolMax() {
  if (process.env.VERCEL && isPostgresUrl()) return 1;
  if (process.env.DB_POOL_MAX) return Number(process.env.DB_POOL_MAX);
  // One connection forces every parallel page query to wait. A small pool
  // still stays well under the Supabase session-pooler limit.
  return process.env.VERCEL ? 4 : 10;
}

export function postgresSsl(url = databaseUrl()) {
  if (process.env.DATABASE_SSL === "false") return undefined;
  const required =
    process.env.DATABASE_SSL === "true" ||
    url.includes("supabase.co") ||
    url.includes("pooler.supabase.com");
  if (!required) return undefined;
  const supabase = url.includes("supabase.co") || url.includes("pooler.supabase.com");
  if (supabase) return { rejectUnauthorized: true, ca: SUPABASE_ROOT_CA };
  const configured = process.env.DATABASE_SSL_CA?.replace(/\\n/g, "\n").trim();
  return configured ? { rejectUnauthorized: true, ca: configured } : { rejectUnauthorized: true };
}
