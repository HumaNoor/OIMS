# AI-Powered Order and Inventory Management System (OIMS)

An enterprise-grade, full-stack Order and Inventory Management System built with **React, TypeScript, Vite, Tailwind CSS, Netlify Functions, Drizzle ORM, and Neon PostgreSQL**.

## Architecture Overview

- **Presentation Layer (`src/`)**: React 19 + TypeScript SPA using TanStack Query, React Hook Form + Zod, Recharts, Lucide Icons, and jsPDF/autotable exports.
- **API & Business Logic Layer (`netlify/functions/`)**: Serverless REST API routed via `netlify/functions/api/index.mts` (`/api/*`), with centralized error handling, JWT + HTTP-only cookie authentication, RBAC middleware, PostgreSQL rate limiting, and atomic transactional services.
- **Data Access & Database Layer (`src/db/`, `drizzle/`)**: Drizzle ORM schema (14 core business tables + configuration/rate-limit tables), relational definitions, Drizzle Kit SQL migrations, and `@neondatabase/serverless` connection pooling.
- **AI Integration Layer (`netlify/functions/services/aiService.ts`)**: Server-side OIMS AI Assistant supporting Google Gemini (`@google/genai`) and OpenAI-compatible models with strict Zod-validated, role-enforced database query tools.

## Project Structure

```text
├── netlify/
│   └── functions/
│       ├── api/            # Modular REST route handlers & entrypoint (index.mts)
│       ├── middleware/     # JWT, HTTP-only cookie, CSRF, RBAC, rate limiting
│       ├── services/       # Transactional business logic & AI database tools
│       └── utils/          # Password hashing (scrypt), JWT, money math, CSV, errors
├── src/
│   ├── components/         # Reusable UI primitives & FloatingAiAssistant
│   ├── db/                 # Drizzle client, schema/tables.ts, relations/
│   ├── hooks/              # AuthContext & session management
│   ├── layouts/            # Responsive dark-navy sidebar & global search header
│   ├── pages/              # Dashboard, Products, Inventory, Orders, Customers, Suppliers, Reports, Notifications, AI Assistant, Users, Settings, Login
│   ├── services/           # Axios client & typed API endpoints
│   ├── types/              # Frontend DTOs
│   └── utils/              # Formatting helpers
├── shared/
│   ├── types/              # Shared RBAC roles, permissions, order statuses, API types
│   └── validators/         # Shared Zod schemas
├── scripts/                # migrate.ts, seed.ts, verify-db.ts
├── drizzle/                # Generated Drizzle Kit PostgreSQL migrations
└── tests/                  # Vitest unit & PostgreSQL integration test suite
```

## Environment Variables

Copy `.env.example` to `.env` and fill in your credentials:

| Variable | Description |
| --- | --- |
| `DATABASE_URL` | Neon PostgreSQL connection string (use `-pooler` endpoint for serverless) |
| `AI_API_KEY` | Google Gemini or OpenAI API key (server-side only) |
| `AI_MODEL` | Model name (e.g. `gemini-2.5-flash` or `gpt-4o-mini`) |
| `JWT_SECRET` | Minimum 32-character random secret for HS256 JWT signing |
| `NODE_ENV` | `development`, `production`, or `test` |
| `FRONTEND_URL` | Allowed frontend origin (e.g. `https://your-site.netlify.app`) |

## Local Development & Database Setup

```bash
# 1. Install dependencies
npm install

# 2. Generate or verify Drizzle migrations
npm run db:generate

# 3. Apply migrations to Neon PostgreSQL
npm run db:migrate

# 4. Seed initial roles, users, catalog, and sample orders
npm run db:seed

# 5. Verify Neon database connectivity & table counts
npm run db:verify

# 6. Start local dev server (with Netlify Functions emulation via @netlify/vite-plugin)
npm run dev
```

### Default Seeded Accounts (change passwords after first login)
- **Administrator**: `admin@oims.enterprise` / `OimsAdmin2026!`
- **Inventory Manager**: `inventory@oims.enterprise` / `OimsAdmin2026!`
- **Staff Member**: `staff@oims.enterprise` / `OimsAdmin2026!`

## Testing

```bash
npm run typecheck
npm test
npm run build
```

## REST API Reference

All API endpoints live under `/api/*` and return `{ success: true, data, meta? }` or `{ success: false, error: { code, message } }`.

- `GET /api/health` — Service & PostgreSQL connectivity check
- `POST /api/auth/login` — Authenticate, set HTTP-only JWT cookie, enforce rate limit
- `POST /api/auth/logout` — Clear session cookie
- `GET /api/auth/me` — Current authenticated user and RBAC permissions
- `PATCH /api/auth/profile` — Update own profile / password
- `GET /api/dashboard` — KPIs, sales analytics, trends, distribution, alerts (supports `startDate`, `endDate`)
- `GET /api/search?q=` — Permission-scoped global search
- `GET/POST /api/categories` — List or create product categories
- `GET/POST /api/products`, `GET/PATCH/DELETE /api/products/:id` — Product CRUD & archival
- `GET /api/inventory`, `POST /api/inventory/adjust`, `GET /api/inventory/movements` — Stock levels, adjustments, audit trail
- `GET/POST /api/customers`, `GET/PATCH/DELETE /api/customers/:id` — Customer management & order history
- `GET/POST /api/suppliers`, `GET/PATCH/DELETE /api/suppliers/:id` — Supplier management & supplied catalog
- `GET/POST /api/orders`, `GET /api/orders/:id`, `PATCH /api/orders/:id/status`, `POST /api/orders/:id/cancel` — Transactional order engine with `FOR UPDATE` locking, idempotency, and cancellation stock restoration
- `GET /api/reports`, `GET /api/reports/export` — 8 operational/financial reports + CSV export
- `GET /api/notifications`, `PATCH /api/notifications/:id/read`, `POST /api/notifications/read-all`, `GET /api/activity` — Alerts & audit log
- `GET/POST /api/ai/chat`, `GET/DELETE /api/ai/conversations/:id` — OIMS AI Assistant endpoints
- `GET/POST/PATCH /api/users`, `GET /api/roles`, `GET/PATCH /api/settings` — Admin user & system configuration
