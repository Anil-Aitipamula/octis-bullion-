# Bullion — Gold & Silver Inventory Management System

**Bullion** is a production-grade bullion inventory and transaction management system for Indian jewellery and bullion traders. It is a **completely independent application** and has **zero coupling** with Pawnify.

## Technology Stack

| Layer | Technology |
|-------|-----------|
| Framework | Next.js 16 (App Router) |
| UI Library | React 19 |
| Language | TypeScript 5 |
| Styling | Tailwind CSS v4 |
| Database ORM | Prisma 7 |
| Database | PostgreSQL |
| Authentication | Better Auth |
| Validation | Zod |
| Testing | Vitest |
| Icons | Lucide React |
| Charts | Recharts |

## Getting Started

### 1. Prerequisites

- Node.js 18+
- PostgreSQL (local or remote)

### 2. Environment Setup

```bash
cp .env.example .env.local
# Edit .env.local with your DATABASE_URL, DIRECT_URL, BETTER_AUTH_SECRET
```

### 3. Install Dependencies

```bash
npm install
```

### 4. Database Setup

```bash
npm run db:push    # Push schema to database
npm run db:seed    # Seed initial data (metals, purities, admin user)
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

```
Admin:  admin@vibhavagold.com  /  VibhavaGold@Admin1
Staff:  staff@vibhavagold.com  /  VibhavaGold@Staff1
```

> **Change these immediately after client handoff.**

## Scripts

| Script | Description |
|--------|-------------|
| `npm run dev` | Start app (frontend + backend) on port 3001 |
| `npm run build` | Production build |
| `npm run test` | Run unit tests |
| `npm run typecheck` | TypeScript type check |
| `npm run lint` | ESLint |
| `npm run db:push` | Push Prisma schema |
| `npm run db:seed` | Seed database |
| `npm run db:studio` | Prisma Studio |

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
- Separate Prisma schema (`bullion_db` database)
- Separate Better Auth instance
- Separate `BETTER_AUTH_SECRET`
- No `../Pawnify/...` imports anywhere
- No shared source directories

## Architecture

See [ARCHITECTURE.md](./ARCHITECTURE.md) for full architecture documentation.