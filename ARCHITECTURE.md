# Bullion — Architecture Document

## Overview

Bullion is a standalone bullion (gold/silver) inventory and transaction management system. It is completely independent of Pawnify.

## Technology Stack

| Layer | Choice | Rationale |
| :--- | :--- | :--- |
| Framework | Next.js 16 App Router | SSR, file-based routing, Server Actions |
| Language | TypeScript 5 | Type safety across the stack |
| Styling | Tailwind CSS v4 | Same design system as Pawnify ecosystem |
| ORM | Sequelize ORM | Mature ORM with TypeScript models |
| Database | MySQL (InnoDB) / Postgres | ACID relational DB |
| Auth | Better Auth | Session-based auth |
| Validation | Zod | Schema-first runtime validation |
| Testing | Vitest | Fast unit tests |

## Folder Structure

Code is split into **frontend**, **backend**, and **shared**. Route URLs are unchanged; `(group)` folders are Next.js route groups only.

```
Octis-Bullion/
├── docs/                         # Product docs + archive/
├── scripts/                      # Ops / seed helpers
├── supabase/migrations/
├── tests/unit/
├── AGENTS.md
├── ARCHITECTURE.md
├── DEPLOYMENT.md
├── README.md
└── src/
    ├── app/                      # FRONTEND routes (pages / layouts / colocated *-client.tsx)
    │   ├── (auth)/login/
    │   ├── api/auth/[...all]/   # Auth HTTP handler (thin)
    │   ├── layout.tsx
    │   ├── page.tsx
    │   ├── globals.css
    │   └── (app)/                # Authenticated shell
    │       ├── layout.tsx
    │       ├── (core)/dashboard/
    │       ├── (trade)/          # purchases, sales, exchanges, refines, payments, …
    │       ├── (inventory)/      # stock*, adjustments, denominations
    │       ├── (parties)/        # counterparties, outstanding, …
    │       ├── (cash)/           # cash-*, bank-accounts, daybook, …
    │       ├── (analytics)/      # reports/*
    │       └── (config)/         # settings, masters, rates, profile
    │
    ├── frontend/                 # FRONTEND shared UI
    │   ├── components/
    │   │   ├── layout/           # Sidebar, AppShell, PageHeader, theme, tabs
    │   │   ├── ui/
    │   │   ├── parties/
    │   │   └── reports/
    │   └── hooks/                # useUrlDateRange, voucher suggest, …
    │
    ├── backend/                  # BACKEND (server-only)
    │   ├── actions/              # "use server" RPC — auth + Zod + call service
    │   ├── services/             # Business logic, Decimal math, transactions
    │   ├── validations/          # Zod schemas
    │   ├── db/                   # Sequelize, models, ensure-* schema helpers
    │   └── auth/                 # Better Auth + requireUser / requireAdmin
    │
    └── shared/                   # SHARED (pure / isomorphic helpers)
        ├── domain/               # stock math, shop money, outstanding signs, …
        ├── utils/                # formatters, export, serialize, errors
        ├── assay/                # line metrics
        ├── purity/               # purity lists / match
        ├── voucher/              # voucher number helpers
        ├── party/
        ├── env/
        └── shims/                # build stubs for optional dialects
```

### Import conventions

| Need | Import from |
| :--- | :--- |
| UI / shell | `@/frontend/components/...`, `@/frontend/hooks/...` |
| Server actions / services / DB | `@/backend/actions/...`, `@/backend/services/...`, `@/backend/db` |
| Pure helpers | `@/shared/domain/...`, `@/shared/utils/...` |
| Route pages | stay under `src/app/...` (frontend entry) |

### Layer rules

1. **`src/app`** — route composition and screen clients only.
2. **`src/frontend`** — reusable UI and client hooks. No Sequelize / server actions here.
3. **`src/backend`** — DB, auth, validations, services, server actions. No React components.
4. **`src/shared`** — pure helpers safe to import from frontend or backend (no DB I/O).

## Stock formula

`Available = Opening + Purchased − Sold ± Adj + Exchange in − Exchange out + Refine in − Refine out`
