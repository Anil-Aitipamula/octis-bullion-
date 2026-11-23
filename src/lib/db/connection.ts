import { SUPABASE_ROOT_CA } from "./supabase-root-ca";

export function databaseUrl() {
  return process.env.DATABASE_URL || "";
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
  if (process.env.DB_POOL_MAX) return Number(process.env.DB_POOL_MAX);
  return process.env.VERCEL ? 1 : 10;
}

export function postgresSsl(url = databaseUrl()) {
  if (process.env.DATABASE_SSL === "false") return undefined;
  const required =
    process.env.DATABASE_SSL === "true" ||
    url.includes("supabase.co") ||
    url.includes("pooler.supabase.com");
  if (!required) return undefined;
  const configured = process.env.DATABASE_SSL_CA?.replace(/\\n/g, "\n").trim();
  const supabase = url.includes("supabase.co") || url.includes("pooler.supabase.com");
  const ca =
    configured && configured.includes("BEGIN CERTIFICATE")
      ? configured
      : supabase
        ? SUPABASE_ROOT_CA
        : undefined;
  return ca ? { rejectUnauthorized: true, ca } : { rejectUnauthorized: true };
}
