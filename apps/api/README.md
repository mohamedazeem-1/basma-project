# Basma API (Node.js · NestJS)

REST API for Basma: multi-tenant, PostgreSQL with row-level security, payroll through
`@basma/payroll-eg`.

## Run it locally

Requires Node.js 22.6+ and Docker.

```bash
# from the repo root
docker compose up -d              # PostgreSQL 17 on localhost:5433 (+ basma_test database)
cp apps/api/.env.example apps/api/.env   # then fill JWT_SECRET and the passwords
npm install
npm run build -w @basma/api
npm run db:migrate -w @basma/api  # creates the basma_app role and the schema
npm run db:seed -w @basma/api     # loads the Egypt rule pack into rule_entries
npm run admin:create -w @basma/api -- you@basma.app "Full Name"  # a Basma staff account for the admin panel
npm run start -w @basma/api       # http://localhost:3000/api/v1
```

`npm run dev -w @basma/api` recompiles and restarts on change.
`npm test -w @basma/api` builds, then runs unit and integration tests against the `basma_test` database.

## How multi-tenancy works

- Every company table has `company_id` and a policy `company_id = app_company_id()`.
- The API connects as `basma_app`: not a superuser, no `BYPASSRLS`, not the table owner. The
  policies always apply to it.
- `DbService.tenant(companyId, fn)` opens a transaction and runs
  `set_config('app.company_id', …, true)` first. All service code goes through it, so a bug in a
  `where` clause cannot leak another company's rows.
- Sign-in, which happens before the company is known, goes through the narrow
  `auth_user_by_email()` security-definer function.
- The integration tests check this at the database level (`test/api.test.ts`, "row-level security").

## Laws are data

The figures used by payroll and leave (minimum wage, insurance limits and rates, tax brackets,
Martyrs Fund, overtime premiums, leave days, severance) live in the `rule_entries` table, one
dated row per entry. `npm run db:seed` loads the pack shipped in `libs/payroll-eg`; it never edits
existing rows. Each payroll run stores the exact pack it used in `payroll_runs.rules_snapshot`.

Basma staff change the figures from the admin panel (`/admin/...` below), not by deploying code:

- A new decree is a new dated entry. The figures are checked against tight ranges, then the
  engine runs on sample salaries with the new pack; the preview shows net pay before and after.
- An entry that has started applying is frozen by a database trigger: it can only be marked as
  reviewed. A scheduled entry (starting in the future) can be removed.
- Every add, review and removal is kept in `rule_changes` with who did it and why.
- Staff accounts (`platform_admins`) are separate from company users. Two-factor sign-in is
  always on, tokens last 2 hours, and company tokens are refused on admin routes (and the other
  way round).

## Modules and endpoints (`/api/v1`)

| Area | Endpoints | Who |
|---|---|---|
| auth | `POST auth/register` (company + owner; `acceptTerms: true` required), `POST auth/login`, `GET auth/methods`, `POST auth/phone/request·verify`, `POST auth/password/forgot·reset`, `GET auth/me`, `POST auth/change-password`, `POST auth/sign-out-others`, `POST auth/2fa/setup·enable·disable` | public / signed in |
| company | `GET·PATCH company` (settings: daily divisor, working hours, grace, rest days, geofence, overtime and absence), `GET·POST company/departments` | owner, hr edit |
| employees | `GET employees`, `GET employees/me`, `GET·PATCH employees/:id`, `POST employees`, `POST employees/:id/terminate`, `GET employees/:id/export` (all data as JSON) | hr edits; managers see their team without pay; employees see themselves |
| attendance | `POST attendance/check-in·check-out` (GPS or rotating QR), `POST attendance/sync` (offline, idempotent by `clientRef`), `GET attendance`, `GET attendance/today`, `GET attendance/qr`, `POST attendance/manual` | |
| schedule | `GET shifts`, `POST shifts/check` (Law 14/2025 warnings without saving), `POST·PATCH·DELETE shifts`, `GET·PUT rota?from=&to=` (per-day overrides), `GET holidays?year=`, `GET holidays/suggested`, `POST holidays/import`, `POST·PATCH·DELETE holidays` | owner, hr edit shifts and holidays; managers edit the rota; everyone reads holidays |
| leave | `GET·POST leave/requests` (annual, casual, sick, unpaid, maternity, hajj, exam, other), `POST leave/requests/:id/approve·reject·cancel`, `GET leave/balance/me`, `GET leave/balance/:employeeId` | manager or hr approves |
| contracts | `GET·POST employees/:id/contracts` (fixed or indefinite; full time, part time or remote), `GET contracts/:id/document` (printable Arabic contract), `GET contracts/expiring?days=` | owner, hr; the employee reads their own |
| assets | `GET·POST assets`, `PATCH assets/:id`, `POST assets/:id/assign·return`, `GET assets/me`, `POST assets/assignments/:id/acknowledge`, `GET employees/:id/assets` | owner, hr; the employee confirms receipt |
| requests | `POST requests`, `GET requests/me`, `GET requests[?status=]`, `POST requests/:id/issue·reject·cancel`, `GET requests/:id/letter` (printable Arabic or English letter) | employee asks; owner, hr issue |
| announcements | `GET announcements`, `POST announcements` (everyone or one department), `POST announcements/:id/read`, `DELETE announcements/:id` | everyone reads; owner, hr post |
| payroll | `POST payroll/runs` (calculate / recalculate a month's draft with overtime, bonus, deductions), `GET payroll/runs[/:id]`, `POST payroll/runs/:id/approve`, `GET payroll/runs/:id/bank-file`, `GET payroll/runs/:id/insurance-file`, `GET payroll/tax-file?year=&quarter=`, `GET payroll/payslips/me`, `POST payroll/settlement/:employeeId` | owner, hr, accountant; owner/accountant approve |
| loans | `GET loans[?employeeId=]`, `GET loans/me`, `POST loans` (loan in instalments or one-off advance), `POST loans/:id/cancel` | owner, hr, accountant; employees see their own |
| penalties | `GET penalties[?employeeId=&period=]`, `GET penalties/me`, `POST penalties` (days of wage or an amount), `POST penalties/:id/cancel` | owner, hr; employees see their own |
| raises | `GET raises/annual?date=` (who is due and the legal minimum), `POST raises/annual`, `GET employees/:id/salary-history` | owner, hr apply; the employee and accountants read the history |
| rules | `GET rules/:country` | signed in (read only) |
| requisitions | `GET requisitions[?status=]`, `POST requisitions`, `POST requisitions/:id/approve·reject·cancel` | managers ask; owner, hr decide |
| recruiting | `GET·POST recruiting/jobs` (pay range, `showSalary`, `requisitionId`), `GET·PATCH recruiting/jobs/:id`, candidates, stages, interviews, `PUT …/offer`, `POST recruiting/estimate`, `POST …/hire` | owner, hr |
| careers | `GET careers/:slug`, `POST careers/:slug/jobs/:jobId/apply` (PDF CV, consent) | public, rate limited |
| onboarding | `GET onboarding`, `GET onboarding/me`, `GET onboarding/:employeeId`, `POST onboarding/:employeeId/start`, `PATCH onboarding/tasks/:id` | hr; managers and employees tick their own tasks |
| billing | `GET billing/plans` (public), `GET billing/subscription`, `POST billing/checkout`, `GET billing/invoices`, `GET billing/invoices/:id`, `POST billing/invoices/:id/pay`, `DELETE billing/card`, `POST billing/paymob/callback?hmac=` (public, signed) | plans: anyone; status: signed in; checkout, card: owner; invoices: owner, accountant |
| admin billing | `GET admin/billing/subscriptions`, `GET admin/billing/companies/:id/invoices`, `POST …/invoices/:id/mark-paid`, `POST …/extend-trial`, `POST admin/billing/run` | Basma staff |
| job roles | `GET job-roles`, `POST job-roles`, `PATCH·DELETE job-roles/:id`, `PUT job-roles/:id/members`, `GET·PUT employees/:id/job-roles` | list: signed in; changes: owner, hr |
| performance reviews | `GET·POST review-cycles`, `GET review-cycles/defaults`, `GET review-cycles/:id`, `POST review-cycles/:id/close`, `POST review-cycles/:id/share`, `GET reviews/me`, `GET reviews/team[?cycleId=]`, `GET reviews?employeeId=`, `GET reviews/:id`, `PUT reviews/:id/self`, `PUT reviews/:id/manager`, `POST reviews/:id/share`, `POST reviews/:id/acknowledge` | cycles and sharing: owner, hr; the manager writes; the employee rates themself and confirms |
| daily reports | `GET reports/me`, `PUT reports/me/:date`, `GET reports/team[?date=&roleId=]`, `GET reports?employeeId=&from=&to=`, `POST reports/:id/review` | employees write their own; the direct manager and HR read and review |
| notifications | `GET notifications[?category=]`, `GET notifications/unread`, `POST notifications/:id/read`, `POST notifications/read-all`, `POST·DELETE notifications/push-token` | the signed-in user's own |
| documents | `GET·POST documents/me` (PDF/JPG/PNG, checked by content, 8 MB), `GET·POST documents/employee/:id`, `GET documents/:id/file`, `POST documents/:id/review`, `GET documents/pending`, `DELETE documents/:id` | the employee and HR; managers do not see them |
| resignations | `GET resignations/me`, `POST resignations`, `POST resignations/:id/withdraw`, `GET resignations`, `GET resignations/employee/:id`, `POST resignations/:id/accept` | employee submits; manager and HR see; HR accepts |
| admin | `POST admin/auth/login`, `GET admin/companies`, `GET admin/rules/:country`, `POST admin/rules/:country/preview`, `POST admin/rules/:country`, `POST admin/rules/:country/:kind/:from/review`, `DELETE admin/rules/:country/:kind/:from` | Basma staff only |
| audit | `GET audit[?entity=&entityId=&action=&from=&to=&before=]`, `GET audit/verify` | owner, hr (read only) |
| health | `GET /health` | public |

Roles: `owner`, `hr`, `accountant`, `manager`, `employee`.

## Sign-in by mobile number

Employees can sign in with the mobile number HR saved on their record and a 6-digit code by SMS.

- `SMS_PROVIDER` picks the gateway: `console` (default outside production) writes the message
  to the API log, `twilio` sends real SMS (`TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`,
  `TWILIO_FROM`). With none set in production, phone sign-in is off and `GET auth/methods`
  says so. Another gateway is a class in `src/sms/sms.ts`.
- A code lasts 5 minutes, works once, and locks after 5 wrong tries. A number gets at most 3
  codes per 15 minutes, on top of the per-IP limit. Only a keyed hash of the code is stored.
- The request answers the same for unknown numbers and sends nothing, so it can't be used to
  find out who works where or to send texts to random numbers.
- Someone with an authenticator app still enters its code. A number saved on two accounts
  (two companies) has to use email.

## Email and "forgot password"

- `MAIL_PROVIDER` picks the service: `console` (default outside production) writes the email to
  the API log, `resend` sends real email (`RESEND_API_KEY`, and `MAIL_FROM` on a domain verified
  in Resend). With none set in production, email is off: `GET auth/methods` says
  `passwordReset: false`, the apps hide the link, and welcome emails are skipped. Another service
  is a class in `src/mail/mail.ts`.
- Links in emails point at `APP_URL` (default: the first CORS origin).
- `POST auth/password/forgot` answers the same for unknown or deactivated emails and sends
  nothing; the email goes out after the answer, so timing doesn't tell either. A person gets at
  most 3 links per 15 minutes, on top of the per-IP limit. A new link replaces older ones.
- A link works once, for 30 minutes. Only a keyed hash of the token is stored
  (`password_reset_tokens`, `017_password_reset.sql`). Setting the password through it does not
  skip two-factor sign-in.
- Emails sent: welcome to a new company owner, the reset link, and "your password was changed"
  after a reset or a change in settings.

## Sessions and security headers

- Every access token carries the account's `session_version` (`018_session_version.sql`). On
  each request the guard reads the account through `auth_session()`: a deactivated user, a
  token from before a new password, or one from before "sign out of other devices" gets 401 at
  once. The role and employee come from the account, not the token, so a role change applies on
  the next request.
- A new password (in settings or by email link) and `POST auth/sign-out-others` end every other
  session; the first two return a fresh token for the device that asked.
- Security headers come from helmet: a strict Content-Security-Policy (the API serves no
  scripts, only inline styles in printable pages), no framing, `nosniff`, no `X-Powered-By`,
  and HSTS in production.
- Behind a load balancer set `TRUST_PROXY` (usually `1`), so rate limits see each visitor's IP
  rather than the proxy's.

## Personal data (Law 151/2020)

- **Encryption at rest.** National IDs, bank accounts, selfies, employee documents and CVs are
  encrypted by the API with AES-256-GCM (`src/common/crypto.ts`) before they reach the
  database. The key is `DATA_ENCRYPTION_KEY` (32 random bytes, base64); the API refuses to start
  without it. Keep a copy outside the server: without the key the data can't be read, and
  changing it on a database with data makes that data unreadable. The "same national ID twice"
  check uses a keyed hash per company (`national_id_idx`), so the ID itself is never stored in
  plain form. Data saved before this existed was encrypted by migration 008.
- **Who sees the national ID.** HR, payroll roles and the employee. A manager looking at their
  team gets `null`.
- **Data export.** `GET employees/:id/export` returns everything held about one employee as JSON:
  profile, account (no password hash or 2FA key), attendance, selfies and documents (listed, not
  included), leave, approved payslips, onboarding, resignations, notifications. The employee can
  ask for their own (web profile, or Account → "A copy of my data" in the app); HR for anyone.

## Audit log

`audit_log` records who did what and when: employee added, edited (field by field, before and
after; national ID and bank account only as "changed"), or terminated; payroll calculated,
recalculated, approved, bank file downloaded; company settings changed; employee data exported.
The entry is written in the same transaction as the change, so one can't happen without the
other.

- Rows can be added, never changed or deleted: a trigger refuses it even for the table owner, and
  the API role only has `select, insert`. The platform rule-pack log (`rule_changes`) has the
  same guard.
- Each row stores a SHA-256 of itself and the row before it (per company). `GET audit/verify`
  recomputes the chain, so a row edited directly in the database, with the guard switched off,
  shows up.
- The web app shows it under "Audit log" (filters by area and date) and on each employee's
  "Change history" tab.

## Shifts, holidays and overtime

What an employee is expected to work on a day comes from, in order: a public holiday, the
weekly rota (a shift or a day off for that date), the employee's own shift, then the company's
working hours and rest days from settings.

- A shift has a start, an end (it can pass midnight), a break, a grace period and working days.
  Saving one returns warnings, not errors: more than 8 working hours, more than 10 hours on site,
  a break under one hour, more than 48 hours a week, no weekly rest day. The rota also warns on
  seven working days in a row.
- Each check-out stores the day type (work, rest, holiday), the scheduled minutes and overtime
  minutes split into day, night (19:00 to 07:00 by default) and rest-day/holiday. A night-shift
  check-out is attached to the day before when that day is still open.
- Overtime under `overtimeMinMinutes` (30 by default) is ignored. Work on a rest day or a public
  holiday counts in full as rest-day overtime.
- Payroll sums those minutes for the month when `overtimeFromAttendance` is on. Hours typed into a
  run's adjustments win over attendance. With `deductAbsence` on, each working day up to
  yesterday with no check-in and no approved leave is deducted at the daily wage.
- Changing a shift, an employee's shift or a holiday recomputes attendance from the start of
  last month. Leave requests count working days from the same plan, so rest days and holidays
  are not taken from the balance.
- `GET holidays/suggested` lists Egypt's fixed holidays and estimated Islamic ones for 2026 and
  2027 (marked tentative). HR confirms or moves them when the official decree is published.

## Payroll calculation notes

- Fixed pay = basic + allowances. A month the employee joined or left in is paid per calendar
  day at the daily wage (monthly ÷ company divisor, 30 by default).
- Approved unpaid leave is deducted per calendar day at the daily wage.
- Overtime: hours × hourly wage of basic + allowances × (1 + premium from the rule pack), split
  into day, night and rest-day hours (see above).
- Absence (when on): daily wage × absent days.
- Insurance, salary tax, Martyrs Fund and net come from `calculateMonthlyPayroll`.
- Loans and penalties are taken after tax, penalties first, then loans, and never take the net
  below zero. Penalties are capped at 5 days' wage a month (`PENALTY_CAPPED`); an instalment that
  does not fit stays on the loan (`LOAN_NOT_FULLY_DEDUCTED`). Each run stores the instalment it took
  per loan (`loan_payments`); recalculating a draft rewrites them, approving makes them final.
- Approving a run locks it; the bank, insurance and tax files can only be exported from approved runs.

## Annual raise, insurance and tax files

- `GET raises/annual` lists active employees with a year of service on the date and the legal
  minimum: 3% of the insurable wage within the insurance limits (rule pack `annualRaise`). HR can
  give more, never less. Applying adds the raise to the basic salary (and to a manually set
  insurable wage) and writes `salary_changes`. Pay edits on the employee form are recorded there
  too, as `adjustment`.
- Insurance file (per approved run): employer number, each employee's national ID, social insurance
  number (new employee field), insurable wage, employee and employer shares. Rows with no insurance
  number are marked.
- Salary tax file (per quarter): per employee gross, employee insurance, taxable amount, salary tax
  and Martyrs Fund from the quarter's approved runs, with a total row, for the quarterly return.
- Both are CSV in our own column layout; the NOSI and Tax Authority upload formats still need
  mapping (see docs/legal-review.md).

## Contracts, assets, letters and announcements

- A new contract supersedes the employee's current one. Its pay and job title are copied from the
  employee record, so the printed contract shows the figures on the day it was made. Remote
  contracts set the employee's `work_mode` to `remote`: their check-ins skip the office geofence.
- Contract warnings (saved anyway): probation over 3 months, a second probation with the same
  employer, renewing a fixed-term contract. HR sees contracts ending and probations ending in the
  next 30 days on the dashboard.
- Assets: one open hand-over per asset. The employee is notified and confirms receipt in the app;
  that confirmation (time stamped) is the electronic acknowledgement. The offboarding page warns
  about assets not yet returned. A held asset cannot be retired.
- Letters (salary certificate, employment letter, experience certificate) freeze the figures and a
  reference number `HR-YYYY-NNNN` when issued, so a reprint matches the original. After an
  employee leaves only an experience certificate can be requested (HR files it for them).
- Leave: maternity is 120 calendar days, women only, at most 3 times; hajj is 30 calendar days,
  once, after 5 years of service; exam leave needs a reason. Only annual and casual leave use the
  balance and must stay within one year.
- Letters and contracts are plain HTML pages with no scripts (`Content-Security-Policy:
  default-src 'none'`), ready to print; the phone turns them into a PDF.

## Requisitions, push notifications and two-level leave approval

- Job requisition (SDLC FR-25): a manager (or HR) asks for headcount with a reason (new position or
  replacing someone), contract type, a budget range, a date and why. Owner or HR approve; nobody
  approves their own request except the owner, and a decline needs a reason the manager sees.
  HR then posts the job from it: the job form opens filled in, and `POST recruiting/jobs` with
  `requisitionId` links the two (one job per approved requisition). The requisition shows the
  job's status and how many were hired.
- Jobs have an optional pay range; the careers page shows it only with `showSalary`.
- Push: every in-app notification is also sent to the user's phones through Expo's push service,
  in the language the app uses (`users.locale`, set when the phone registers), with the link the
  app opens and the unread count as the badge. Pushes go out only after the transaction commits
  (`afterCommit` in `db.service.ts`), so a failed request sends nothing. Tokens Expo reports as
  unregistered are deleted; signing out on the phone removes its token. `PUSH_PROVIDER`: `expo`
  (production default), `console` (development default), `memory` (tests) or `off`.
- Two-level leave approval (SDLC FR-08) is a company setting (`leaveHrApproval`, off by default).
  When on, the direct manager's approval is recorded (`manager_approved_at`) and the request stays
  pending until HR approves; HR can also decide directly. Without a manager HR decides, as before.

## Subscriptions and billing

- Plans live in `src/billing/plans.ts` (SDLC FR-20), EGP per active employee per month before 14% VAT:
  Starter free up to 5 employees (attendance and leave), Basic 45 (minimum 10, adds payroll),
  Pro 75 (adds shifts and the rota), Enterprise by quote. Annual = 10 months for 12.
- Every new company gets a 14-day Pro trial, no card. When it ends: 5 employees or fewer → Starter;
  more → 7 days of grace to choose a plan, then read-only.
- Checkout makes an invoice and a Paymob payment link (card, mobile wallet or Fawry/kiosk); annual
  plans can also be paid by bank transfer / InstaPay, which Basma staff confirm in the admin panel.
  A card saved at checkout (Paymob card token, stored encrypted) renews automatically through a
  MOTO integration. A failed charge is retried every 48 hours, 3 times; 7 days after the period
  ended the account turns read-only. No data is ever deleted, and paying turns it back on.
- Paymob callbacks are trusted only with a valid HMAC-SHA512 and are handled once each
  (`billing_events`). The paid amount must equal the invoice total.
- `SubscriptionGuard` (after `AuthGuard`) answers 402 with a `code`: `read_only` for any change
  in a read-only account (billing, sign-in and notifications still work), `plan_feature` for
  payroll on Starter and shift changes below Pro, `plan_limit` for a 6th employee on Starter.
- The billing job runs hourly (`BILLING_JOB=off` to stop it) and from the admin panel.
- `BILLING_PROVIDER=fake` (development) replaces Paymob's page with `/api/v1/billing/fake-checkout`.
- Not built: ETA e-invoice submission (paid invoices are queued with `eta_status = 'pending'`),
  proration when changing plan mid-period (a new plan starts a new period), refunds.

## Job roles and daily reports

- A **job role** (developer, content writer…) is what the employee does. It is not a sign-in
  permission: those stay owner / hr / manager / employee. An employee can have several roles.
- Each role can add its own questions to the daily report (`report_fields`): text, long text,
  number or link, required or not. Renaming a question keeps its key, so old answers still match.
- An employee writes one report per day: what they did (required), the role questions, what is
  blocking them, what is next and hours. They can write or edit today's and up to 3 days back.
  Answers are saved with the role and question name as they were that day.
- The direct manager and HR see the team's reports for a day, with who has not written yet (people
  on leave are marked) and a weekend notice. Marking a report as read (with an optional note)
  notifies the employee and locks the report.
- Job roles and daily reports are part of the employee's data export (Law 151/2020).

## Performance reviews

- HR opens a **review cycle** (name, period, due date, optionally one department) with its own
  criteria and weights that add up to 100; the default is quality 30, productivity 25,
  teamwork 20, discipline 15, initiative 10. Every active employee hired before the period ends
  gets a review, with their direct manager as reviewer (no manager: HR reviews).
- Steps: `self` (the employee rates each criterion 1-5, can save a draft) → `manager` (the
  manager rates each criterion with an optional note, writes strengths, what to improve, goals
  and a comment; the score is the weighted average) → `hr` (HR shares one review or every
  finished review of the cycle) → `shared` → `acknowledged` (the employee confirms reading it,
  with an optional comment; this is not agreement). A cycle can skip the self review.
- The employee does not see the manager's ratings, notes or score until HR shares them, also not
  in the data export. A closed cycle cannot be changed. Each step notifies the next person.

## Not built yet

From the original plan:
BullMQ background payroll, the official NOSI / ETA upload layouts, training, review criteria per job role,
ETA e-invoice submission, support in the admin panel.
