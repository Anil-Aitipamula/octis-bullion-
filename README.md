# Bullion — Gold & Silver Inventory Management System

**Bullion** is a production-grade bullion inventory and transaction management system for Indian jewellery and bullion traders. It is a **completely independent application** and has **zero coupling** with Pawnify.

## Technology Stack

| Layer | Technology |
|-------|-----------|
| Framework | Next.js 16 (App Router) |
| UI Library | React 19 |
| Language | TypeScript 5 |
| Styling | Tailwind CSS v4 |
| Database ORM | Sequelize ORM |
| Database | MySQL (MariaDB) / PostgreSQL |
| Authentication | Better Auth |
| Validation | Zod |
| Testing | Vitest |
| Icons | Lucide React |
| Charts | Recharts |

## Getting Started

### 1. Prerequisites

- Node.js 18+
- MySQL / MariaDB (local) or PostgreSQL

### 2. Environment Setup

```bash
cp .env.example .env.local
# Edit .env.local with your DATABASE_URL (or MYSQL_* vars), BETTER_AUTH_SECRET, BETTER_AUTH_URL
```

### 3. Install Dependencies

```bash
npm install
```

### 4. Database Setup

```bash
npm run db:sync    # Sync schema and seed initial data (metals, purities, admin/staff users)
```

### 5. Run Dev Server (frontend + backend together)

From the **repo root** only — one process serves both:

```bash
npm run dev        # http://localhost:3001
```

| Part | Folder | How it runs |
|------|--------|-------------|
| Frontend | `src/app`, `src/frontend` | React pages / UI in the browser |
| Backend | `src/backend` | Server Actions + DB/services on the same Next server |
| Shared | `src/shared` | Imported by both |

You do **not** need a second terminal or a separate API port. `npm run dev` starts Next.js, which loads UI and `src/backend` together.

### 6. Default Credentials (after seed)

Local MySQL uses separate logins. These are not created on the client database.

```
Admin:  admin@bullion.local  /  LocalBullion@Admin1
Staff:  staff@bullion.local  /  LocalBullion@Staff1
```

Client Postgres seed:

```
Admin:  admin@vibhavagold.com  /  VibhavaGold@Admin1
Staff:  staff@vibhavagold.com  /  VibhavaGold@Staff1
```

> **Change the client passwords immediately after handoff.**

## Scripts

| Script | Description |
|--------|-------------|
| `npm run dev` | Start app (frontend + backend) on port 3001 |
| `npm run build` | Production build |
| `npm run test` | Run full Vitest suite (requires `bullion_test_db`) |
| `npm run test:pure` | Run CI-safe pure unit tests (no DB) |
| `npm run typecheck` | TypeScript type check |
| `npm run lint` | ESLint |
| `npm run ci` | Run lint, typecheck, pure tests, and production build |
| `npm run db:sync` | Sync schema and seed database |
| `npm run db:seed` | Seed database |
| `npm run db:schema:postgres` | Export PostgreSQL schema |
| `npm run db:migrate:dry-run` | Dry-run MySQL-to-Postgres migration check |

## Domain Modules

| Module | Path | Status |
|--------|------|--------|
| Auth | `src/backend/auth/` | ✅ |
| Database | `src/backend/db/` | ✅ |
| Services | `src/backend/services/` | ✅ |
| Validations | `src/backend/validations/` | ✅ |
| UI shell | `src/frontend/components/` | ✅ |
| Shared helpers | `src/shared/` | ✅ |
| Dashboard | `src/app/(app)/(core)/dashboard/` | ✅ |
| Purchases | `src/app/(app)/(trade)/purchases/` | ✅ |
| Sales | `src/app/(app)/(trade)/sales/` | ✅ |
| Stock | `src/app/(app)/(inventory)/stock/` | ✅ |
| Reports | `src/app/(app)/(analytics)/reports/` | ✅ |

## Independence from Pawnify

Bullion has **zero runtime dependency** on Pawnify:
- Separate `package.json` and `node_modules`
- Separate Sequelize models and database (`bullion_db`)
- Separate Better Auth instance
- Separate `BETTER_AUTH_SECRET`
- No `../Pawnify/...` imports anywhere
- No shared source directories

## Architecture

See [ARCHITECTURE.md](./ARCHITECTURE.md) for full architecture documentation.