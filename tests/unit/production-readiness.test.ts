import { describe, expect, it } from "vitest";
import { assertProductionEnvironment } from "../../src/lib/env/production";
import { migrationDecision } from "../../scripts/migrate-mysql-to-postgres";

const secret = "production-secret-with-32-characters";

describe("production environment guard", () => {
  it("allows a local process that is not a Vercel deployment", () => {
    expect(() => assertProductionEnvironment({ NODE_ENV: "development" })).not.toThrow();
  });

  it("allows the Next.js build phase without production credentials", () => {
    expect(() =>
      assertProductionEnvironment({ NEXT_PHASE: "phase-production-build", VERCEL_ENV: "production" })
    ).not.toThrow();
  });

  it("refuses a Vercel production process pointed at MySQL or a public secret", () => {
    expect(() =>
      assertProductionEnvironment({
        VERCEL_ENV: "production",
        DATABASE_URL: "mysql://root:password@127.0.0.1:3306/bullion_db",
        BETTER_AUTH_SECRET: secret,
        BETTER_AUTH_URL: "https://bullion.example.com",
        NEXT_PUBLIC_APP_URL: "https://bullion.example.com",
        NEXT_PUBLIC_SUPABASE_SERVICE_ROLE_KEY: "secret",
      })
    ).toThrow(/PostgreSQL/);
  });

  it("accepts a Supabase URL without printing the credential", () => {
    expect(() =>
      assertProductionEnvironment({
        VERCEL_ENV: "preview",
        DATABASE_URL: "postgresql://postgres.example:hidden@aws-0-region.pooler.supabase.com:5432/postgres",
        BETTER_AUTH_SECRET: secret,
        BETTER_AUTH_URL: "https://bullion.example.com",
        NEXT_PUBLIC_APP_URL: "https://bullion.example.com",
      })
    ).not.toThrow();
  });
});

describe("migration approval", () => {
  it("refuses the test database and an unapproved execute", () => {
    expect(
      migrationDecision({
        sourceUrl: "mysql://root:password@127.0.0.1:3306/bullion_test_db",
        execute: false,
      }).ok
    ).toBe(false);
    expect(
      migrationDecision({
        sourceUrl: "mysql://root:password@127.0.0.1:3306/bullion_db",
        targetUrl: "postgresql://postgres:hidden@db.example.supabase.co:5432/postgres",
        execute: true,
      }).ok
    ).toBe(false);
  });

  it("allows a dry run of bullion_db", () => {
    expect(
      migrationDecision({
        sourceUrl: "mysql://root:password@127.0.0.1:3306/bullion_db",
        execute: false,
      }).ok
    ).toBe(true);
  });
});
