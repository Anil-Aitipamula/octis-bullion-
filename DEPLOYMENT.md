# Bullion — CI/CD & Deployment (Local DB + Vercel)

Shop data runs on **local MariaDB/MySQL**. GitHub Actions and Vercel do **not** use a cloud database.

| Layer | What runs | Database |
| --- | --- | --- |
| Local shop (`npm run dev` / `npm run start`) | Full app | Local `DATABASE_URL` (MySQL/MariaDB) |
| GitHub Actions (`CI`) | Lint, typecheck, pure unit tests, `next build` | None |
| Vercel | Hosted Next.js build from Git | None for now (`BULLION_LOCAL_DB_ONLY`) |

Vercel cannot open `127.0.0.1` MySQL. Use the Vercel URL for deploy smoke / UI hosting; run the shop against local DB on this machine until you add hosted Postgres.

---

## 1. Local (source of truth for data)

1. Copy `.env.example` → `.env.local` and set MySQL `DATABASE_URL`.
2. Sync schema / seed: `npm run db:sync`.
3. Develop: `npm run dev` (port **3001**).
4. Production-like locally: `npm run build` then `npm run start`.

Full DB test suite (needs `bullion_test_db`):

```bash
npm test
```

---

## 2. GitHub Actions CI (no cloud DB)

Workflow: [`.github/workflows/ci.yml`](.github/workflows/ci.yml)

On every push/PR to `main`:

1. **Lint · Typecheck · Build** — placeholder env only; no MySQL service.
2. **Unit tests (no DB)** — `npm run test:pure` via `vitest.pure.config.ts`.

Run the same gate locally:

```bash
npm run ci
```

Optional CLI deploy workflow: [`.github/workflows/vercel.yml`](.github/workflows/vercel.yml) (`workflow_dispatch` only). Needs secrets `VERCEL_TOKEN`, `VERCEL_ORG_ID`, `VERCEL_PROJECT_ID`. Prefer the Vercel dashboard Git link instead.

---

## 3. Vercel CD (Git integration)

1. Vercel Dashboard → **Add New… → Project**.
2. Import `https://github.com/Anil-Aitipamula/octis-bullion-`.
3. Framework: **Next.js**. Root: `./`. Build: `npm run build` (see `vercel.json`, region `bom1`).
4. Environment variables (Production + Preview):

| Variable | Required | Notes |
| --- | --- | --- |
| `BULLION_LOCAL_DB_ONLY` | **Yes** (for now) | `true` — skips Postgres URL requirement at boot |
| `BETTER_AUTH_SECRET` | **Yes** | ≥ 32 chars (`openssl rand -base64 32`) |
| `BETTER_AUTH_URL` | **Yes** | Public Vercel URL, e.g. `https://your-app.vercel.app` |
| `NEXT_PUBLIC_APP_URL` | **Yes** | Same public URL |
| `DATABASE_URL` | No while local-only | Omit or leave unset on Vercel |
| `DEBUG` | No | Default `false` |

5. Deploy. Production updates on push to `main`; PRs get preview deployments after CI is green.

When you later add hosted Postgres (Neon/Supabase/etc.): set `DATABASE_URL` to `postgresql://…`, remove `BULLION_LOCAL_DB_ONLY`, migrate with the repo’s Postgres scripts, then re-deploy.

---

## 4. Verify before / after deploy

```bash
npm run ci          # same as GitHub quality + pure tests + build
npm run test:pure   # CI-safe units only
```

After Vercel deploy:

- [ ] `/login` loads.
- [ ] Auth env URLs match the Vercel domain.
- [ ] Do **not** expect stock/purchases/sales against shop data on Vercel until Postgres is connected — use local `npm run start` for real ledgers.

---

## 5. Troubleshooting

1. **CI build fails on env assert** — Build phase sets `NEXT_PHASE=phase-production-build` and skips DB checks. Use the placeholder vars from `ci.yml` if you reproduce locally with `NODE_ENV=production`.
2. **Vercel runtime: Refusing to start … DATABASE_URL** — Set `BULLION_LOCAL_DB_ONLY=true`, or provide a real `postgresql://` URL.
3. **App on Vercel cannot see local MySQL** — Expected. Tunneling localhost into Vercel is out of scope; keep shop DB local or move to hosted Postgres.
4. **Full `npm test` fails in CI** — Expected. Full suites need `bullion_test_db`; only `test:pure` runs in Actions.
