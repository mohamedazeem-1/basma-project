# Basma Web (Angular)

The company dashboard for HR, accountants, managers and owners. Arabic (RTL) is the default;
English (LTR) is switchable per user and remembered in the browser. Font: Readex Pro.
Colours and spacing come from `docs/design/tokens.json` (light and dark), as CSS variables in
`src/styles.scss`.

## Run it locally

Start the API first (see [`apps/api/README.md`](../api/README.md)), then from the repo root:

```bash
npm run start -w @basma/web   # http://localhost:4200, proxies /api to localhost:3000
npm run build -w @basma/web   # production build in apps/web/dist
```

Sign up a company at `/signup`, or sign in at `/login`.

## Screens

| Route | Screen (docs/design/screens) | Roles |
|---|---|---|
| `/login`, `/signup` | 02-web-hr/01-login | — |
| `/app` | 02-web-hr/03-dashboard | everyone |
| `/app/employees`, `/new`, `/:id`, `/:id/edit` | 02-web-hr/04–07 (Egypt fields from 01-web-hr-egypt-new) | list and profile: everyone the API allows; edit: owner, hr |
| `/app/employees/:id/offboarding` | end of service and final settlement | owner, hr |
| `/app/attendance`, `/app/attendance/qr` | 02-web-hr/08–09 | QR screen: owner, hr, manager |
| `/app/leave`, `/app/leave/balances` | 02-web-hr/11–12 | balances: owner, hr, accountant, manager |
| `/app/payroll`, `/:id`, `/:runId/employees/:employeeId` | 02-web-hr/15–17 | owner, hr, accountant (approve: owner, accountant) |
| `/app/settings` | 01-web-hr-egypt-new/09-company-settings-egypt | owner, hr |

The API enforces every role check again; the route guards only keep people off pages they
can't use.

## How it's built

- Angular 22, standalone components, zoneless, signals and `resource()` for data, OnPush.
- `src/app/core`: API client, session (`Auth`) and guards, models, labels, i18n pipes
  (`{{ 'عربي' | t: 'English' }}`, `money`, `egp`, `d`).
- Rates, limits and the minimum wage on screen come from `/api/v1/rules/EG`, never hard-coded.
- Payroll adjustments (overtime hours, bonus, deductions) are saved with the run; recalculating
  keeps them until the run is approved.
- The attendance QR encodes `basma:attendance:<token>`. The mobile app strips the prefix and
  sends the token as `qrToken`.
