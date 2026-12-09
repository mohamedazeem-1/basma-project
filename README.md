# بصمة — Basma

نظام موارد بشرية ورواتب وحضور للشركات المصرية، من التوظيف لحد إنهاء الخدمة.
HR, payroll and attendance platform for Egyptian companies — from hiring to offboarding.

## Structure

```
basma-project/
├── apps/
│   ├── web/        Angular — company dashboard, Basma admin panel, public careers page
│   ├── api/        Node.js (NestJS) — REST API, multi-tenant, background jobs
│   └── mobile/     React Native — employee and manager app
├── libs/
│   └── payroll-eg/ Egypt rules engine: social insurance, salary tax, Martyrs Fund,
│                   minimum wage, overtime, annual raise, end-of-service settlement
└── docs/           Specs and decisions
```

All three apps and the shared libraries are TypeScript.

## Status

| Part | Status |
|---|---|
| `libs/payroll-eg` | Working, with unit tests (`npm test`) |
| `apps/api` | Auth (JWT + 2FA), companies, employees, attendance, leave, payroll, recruiting and onboarding, subscriptions and billing (Paymob), job roles and daily reports, performance reviews, the Basma admin panel (rule packs, companies, subscriptions) — PostgreSQL with RLS, integration tests (`npm run test:api`) |
| `apps/web` | Company dashboard: sign-up, employees, attendance (QR), leave, payroll runs and payslips, hiring and onboarding, offboarding, company settings; subscription and invoices; job roles and daily reports; performance reviews; employee self-service (my attendance, my pay); forgot password and account emails; account security (password, two-step sign-in, sign out other devices); public marketing site with pricing at `/`, privacy policy and terms (`/privacy`, `/terms`) and careers page; Basma admin panel at `/admin` — Arabic/English, light/dark, motion (`npm run start -w @basma/web`) |
| `apps/mobile` | Expo app: check-in by GPS or QR (works offline), attendance history, leave requests and balances, payslips, manager leave approvals, daily reports, performance reviews, password and security, Arabic/English (`npm run start -w @basma/mobile`) |

## Run the API

See [`apps/api/README.md`](apps/api/README.md). In short: `npm run db:up`, copy `apps/api/.env.example` to `apps/api/.env`, then build, migrate, seed and start.

## Deploy

One server with Docker Compose: PostgreSQL, the API, and the website behind Caddy with automatic
HTTPS (`docker-compose.prod.yml`, `apps/api/Dockerfile`, `apps/web/Dockerfile`). Steps and settings
are in [`docs/deploy.md`](docs/deploy.md). CI runs on every push (`.github/workflows/ci.yml`).

## Run the payroll engine tests

Requires Node.js 22.6 or newer (runs TypeScript directly).

```bash
npm test
```

## Key rule: laws are data, not code

Every legal number (minimum wage, insurable wage limits, tax brackets, rates) lives in a
rule pack with an **effective date** (`libs/payroll-eg/src/rules/egypt.ts`). Changing a number
for a new year means adding a dated entry, not changing the calculation code. In production
these packs are stored in the database and edited from the Basma admin panel.

> The legal figures were collected in December 2026 and **must be reviewed by an Egyptian
> labour lawyer and a payroll accountant before launch**. See `docs/legal-review.md`.
