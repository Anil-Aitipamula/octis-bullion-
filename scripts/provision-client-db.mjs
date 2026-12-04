/**
 * Provision a fresh client Postgres (e.g. Supabase Mumbai):
 *   1) Apply all supabase/migrations
 *   2) Seed Vibhava Gold settings, metals, purities, admin/staff users
 *
 * Usage (PowerShell):
 *   $env:DATABASE_URL="postgresql://postgres.[ref]:[PASSWORD]@db.[ref].supabase.co:5432/postgres"
 *   node scripts/provision-client-db.mjs
 *
 * Prefer the direct host (db.*.supabase.co:5432) for migrations, not transaction pooler 6543.
 */
import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const url = process.env.DATABASE_URL || "";

if (!url.startsWith("postgres")) {
  console.error(`
Missing DATABASE_URL (postgresql://...).

Create a Supabase project in Mumbai (ap-south-1), then:

  1. Project Settings → Database
  2. Copy Direct connection (port 5432) into DATABASE_URL
  3. Re-run:  node scripts/provision-client-db.mjs

Pooler tip for Vercel later: use session-mode pooler port 5432 as DATABASE_URL
(Sequelize needs prepared statements; avoid transaction mode 6543).
`);
  process.exit(1);
}

function run(command, args) {
  console.log(`\n> ${command} ${args.join(" ")}`);
  const result = spawnSync(command, args, {
    cwd: root,
    env: process.env,
    stdio: "inherit",
    shell: true,
  });
  if (result.status !== 0) {
    process.exit(result.status || 1);
  }
}

run("node", ["scripts/apply-supabase-migrations.mjs"]);
run("npx", ["tsx", "scripts/seed-mysql.ts"]);

console.log(`
────────────────────────────────────────
 Client DB ready (empty ledger + masters)
 Next: set Vercel env DATABASE_URL (pooler
 session :5432) + DIRECT_URL (db :5432),
 then redeploy.
────────────────────────────────────────
`);
