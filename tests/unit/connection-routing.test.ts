import { afterEach, describe, expect, it, vi } from "vitest";
import { runtimeDatabaseUrl } from "@/backend/db/connection";

const sessionUrl = "postgresql://postgres.project:secret@aws-0-region.pooler.supabase.com:5432/postgres";

afterEach(() => vi.unstubAllEnvs());

describe("production database routing", () => {
  it("keeps the session pooler URL on Vercel (Sequelize needs prepared statements)", () => {
    vi.stubEnv("VERCEL", "1");
    expect(runtimeDatabaseUrl(sessionUrl)).toBe(sessionUrl);
  });

  it("preserves local and non-Supabase database URLs", () => {
    vi.stubEnv("VERCEL", "");
    expect(runtimeDatabaseUrl(sessionUrl)).toBe(sessionUrl);
    vi.stubEnv("VERCEL", "1");
    expect(runtimeDatabaseUrl("postgresql://user:secret@db.example.com:5432/app"))
      .toBe("postgresql://user:secret@db.example.com:5432/app");
  });
});
