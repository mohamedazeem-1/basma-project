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
| `/app/settings` | 01-web-hr-egypt-new/09-company-settings-egypt (plus the careers page address) | owner, hr |
| `/app/hiring` | 01-web-hr-egypt-new/01-jobs | owner, hr |
| `/app/hiring/jobs/:id` | 01-web-hr-egypt-new/02-pipeline (drag a card, or use its menu) | owner, hr |
| `/app/hiring/candidates/:id` | 01-web-hr-egypt-new/03-candidate-offer, with the hire step | owner, hr |
| `/app/employees/:id/onboarding` | 01-web-hr-egypt-new/04-new-hire | HR; the manager and the employee for their own tasks |
| `/careers/:slug` | 06-website/07-careers (public, no sign-in) | anyone |
| `/admin/login`, `/admin` (companies), `/admin/rules` | 01-web-hr-egypt-new/10-admin-rules | Basma staff (separate accounts, always two-factor) |

The API enforces every role check again; the route guards only keep people off pages they
can't use.

## How it's built

- Angular 22, standalone components, zoneless, signals and `resource()` for data, OnPush.
- `src/app/core`: API client, session (`Auth`) and guards, models, labels, i18n pipes
  (`{{ 'عربي' | t: 'English' }}`, `money`, `egp`, `d`).
- Rates, limits and the minimum wage on screen come from `/api/v1/rules/EG`, never hard-coded.
- Payroll adjustments (overtime hours, bonus, deductions) are saved with the run; recalculating
  keeps them until the run is approved.
- Motion lives in `styles.scss` (Motion section): route changes cross-fade with the View
  Transitions API, page sections and table rows arrive in a short stagger, dialogs pop in.
  `prefers-reduced-motion` turns it all off. `shared/count-up.ts` counts numbers up.
- The offer form shows the expected net live from `POST /recruiting/estimate` (the same rules
  engine as payroll). Offers are not emailed yet; HR records when one is sent and answered.
- The admin panel keeps its token in `sessionStorage` (this tab only) and sends it only to
  `/api/v1/admin/...`; company requests keep the company token. A new rule value is tried on
  sample salaries first, and can only be saved after that preview.
- The attendance QR encodes `basma:attendance:<token>`. The mobile app strips the prefix and
  sends the token as `qrToken`.

## Search engines and link previews

- `https://basma.app` in `src/index.html`, `public/robots.txt` and `public/sitemap.xml` is a
  placeholder: the web container replaces it with `SITE_ADDRESS` when it starts
  (`infra/caddy/start.sh`). `Seo` uses the address the site is open at.
- The payslip on the home page and the legal figures come from `GET /site/payslip?gross=`, which uses
  the same engine and rule pack as real payroll. Product claims on the page must exist in the product.
- `GET /site` (`src/app/core/site.ts`) tells the site whether payments are open, whether password
  reset emails work, and the contact address. While payments are off, the pricing section, sign-up
  and the subscription page say Basma is free.
- `index.html` carries the home page's title, description and Open Graph tags, because WhatsApp,
  Facebook, LinkedIn and X read the HTML without running the app. The preview image is
  `public/og-image.png` (1200×630); `public/apple-touch-icon.png` is the home-screen icon.
- `Seo` (`src/app/core/seo.ts`) sets the tab title, description, canonical link and Open Graph
  title for each page from the route's `data.seo`, in the current language. Pages under `/app`
  and `/admin`, and those marked `noindex`, get `<meta name="robots" content="noindex">`.
- `robots.txt` keeps crawlers out of the signed-in app; `sitemap.xml` lists the public pages.
