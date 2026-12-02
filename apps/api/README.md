# Basma API (Node.js · NestJS)

Next step: generate the NestJS app here (`npx @nestjs/cli new api`) and add these modules:

- `auth` — login, 2FA for admin roles, JWT
- `tenants` — company accounts; every table carries `company_id` with PostgreSQL row-level security
- `employees`, `contracts`, `documents`, `assets`
- `recruitment` — jobs, candidates, pipeline stages, offers
- `onboarding`, `offboarding`
- `attendance` — GPS / QR / offline sync, shifts
- `leave`
- `payroll` — uses `@basma/payroll-eg`; runs as a BullMQ job; exports bank, insurance and tax files
- `performance`, `training` (release 2)
- `billing` — plans, Paymob / Fawry, ETA e-invoices
- `rules` — dated country rule packs, edited from the Basma admin panel

Database: PostgreSQL. Queue: Redis + BullMQ. Files: S3-compatible storage.
