const BUILD_PHASE = "phase-production-build";

export function assertProductionEnvironment(
  env: Record<string, string | undefined> = process.env
) {
  if (env.NEXT_PHASE === BUILD_PHASE) return;
  if (env.VERCEL_ENV !== "production" && env.VERCEL_ENV !== "preview") return;

  const problems: string[] = [];
  const localDbOnly =
    env.BULLION_LOCAL_DB_ONLY === "1" || env.BULLION_LOCAL_DB_ONLY === "true";
  const url = env.DATABASE_URL || "";
  const databaseName = (() => {
    try {
      return new URL(url).pathname.replace(/^\//, "");
    } catch {
      return "";
    }
  })();

  // Shop data stays on local MariaDB/MySQL until a hosted Postgres is provisioned.
  // Vercel cannot reach 127.0.0.1 — set BULLION_LOCAL_DB_ONLY on the project to allow boot.
  if (!localDbOnly) {
    if (!url.startsWith("postgres://") && !url.startsWith("postgresql://")) {
      problems.push("DATABASE_URL must be the Supabase PostgreSQL URL");
    }
    if (databaseName === "bullion_db" || databaseName === "bullion_test_db") {
      problems.push("DATABASE_URL must not use bullion_db or bullion_test_db");
    }
  }
  if (!env.BETTER_AUTH_SECRET || env.BETTER_AUTH_SECRET.length < 32) {
    problems.push("BETTER_AUTH_SECRET");
  }
  if (!env.NEXT_PUBLIC_APP_URL) {
    problems.push("NEXT_PUBLIC_APP_URL");
  }
  if (!env.BETTER_AUTH_URL) {
    problems.push("BETTER_AUTH_URL");
  }

  for (const key of Object.keys(env)) {
    if (!key.startsWith("NEXT_PUBLIC_")) continue;
    if (/SERVICE_ROLE|SECRET|PASSWORD|DATABASE_URL|SERVICE_KEY/i.test(key)) {
      problems.push(`${key} must not be public`);
    }
  }

  if (problems.length > 0) {
    throw new Error(`Refusing to start ${env.VERCEL_ENV}: ${problems.join("; ")}`);
  }
}
