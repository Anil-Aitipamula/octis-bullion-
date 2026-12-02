import { describe, expect, it } from "vitest";
import { postgresSsl } from "../../src/backend/db/connection";
import { SUPABASE_ROOT_CA } from "../../src/backend/db/supabase-root-ca";
import { assertProductionEnvironment } from "../../src/shared/env/production";
import { migrationDecision } from "../../scripts/migrate-mysql-to-postgres";

const secret = "production-secret-with-32-characters";

describe("postgres TLS", () => {
  it("verifies a Supabase pooler with the published root and certificate checks on", () => {
    const previous = process.env.DATABASE_SSL_CA;
    process.env.DATABASE_SSL_CA = "-----BEGIN CERTIFICATE-----\nnot-the-pooler-ca\n-----END CERTIFICATE-----";
    const ssl = postgresSsl(
      "postgresql://octis_app.example:hidden@aws-0-ap-south-1.pooler.supabase.com:5432/postgres"
    );
    if (previous === undefined) delete process.env.DATABASE_SSL_CA;
    else process.env.DATABASE_SSL_CA = previous;
    expect(ssl).toEqual({ rejectUnauthorized: true, ca: SUPABASE_ROOT_CA });
  });
});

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

  it("allows Vercel boot without cloud DB when BULLION_LOCAL_DB_ONLY is set", () => {
    expect(() =>
      assertProductionEnvironment({
        VERCEL_ENV: "production",
        BULLION_LOCAL_DB_ONLY: "true",
        BETTER_AUTH_SECRET: secret,
        BETTER_AUTH_URL: "https://bullion.example.com",
        NEXT_PUBLIC_APP_URL: "https://bullion.example.com",
      })
    ).not.toThrow();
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
