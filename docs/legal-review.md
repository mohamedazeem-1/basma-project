# Legal and accounting review before launch

Every figure below lives in `libs/payroll-eg/src/rules/egypt.ts`. A labour lawyer and a payroll
accountant must confirm each one. Entries marked `needsReview: true` in the code are the open ones.

| Rule | Value in code | Source | Open question |
|---|---|---|---|
| Private-sector minimum wage | 7,000 EGP; 8,500 EGP from 1 Jan 2027 | National Wages Council | — |
| Insurable wage limits | 2,700 – 16,700 EGP from 1 Jan 2026 | NOSI, Law 148/2019 | Confirm the 2027 limits when announced |
| Social insurance rates | 11% employee, 18.75% employer | Law 148/2019 | — |
| Salary tax brackets | 0% to 40k, 10%, 15%, 20%, 22.5%, 25%, 27.5% | Law 91/2005 as amended | Start date; rules that remove lower brackets for high incomes |
| Personal exemption | 20,000 EGP / year | Law 91/2005 as amended | — |
| Martyrs Fund | 0.05% of monthly salary | Law 4/2021 | Which salary items it applies to |
| Overtime | +35% day, +70% night, +100% rest day | Labour Law 14/2025 art. 121 | Some reports say +25% for day |
| Annual raise | ≥ 3% of insurable wage | Labour Law 14/2025 | — |
| Annual leave | 15 / 21 / 30 days; 45 with disability; +7 hazardous | Labour Law 14/2025 | Age condition for 30 days |
| Economic-termination severance | 1 month/year for 5 years, then 1.5 | Labour Law 14/2025 art. 241 | Basis wage (basic vs. total) |
| Daily wage | Monthly ÷ 30 (company can choose 26) | Company setting | Default to use |
| Monthly tax method | Annualised month | Standard practice | Year-to-date correction when salary changes |
| Casual leave | 6 days / year, taken from the annual balance | Company setting `casualLeaveDaysPerYear` (not in the rule pack yet) | Confirm the figure and per-request limit under Law 14/2025 |
| Overtime wage basis | Hourly wage of basic + allowances | API payroll (`payroll.service.ts`) | Basic only, or the full wage? |
| Unpaid leave and partial months | Calendar days × monthly ÷ divisor | API payroll | Calendar vs. working days |
| Probation period | Offer form allows 0–6 months, suggests 3 | Recruiting offer (`recruiting.dto.ts`) | Legal maximum under Law 14/2025; can it be repeated with the same employer? |
| New-hire documents | ID, education, criminal record, military certificate (men), birth certificate, photos | Onboarding checklist (`onboarding-template.ts`) | Which are legally required vs. customary; deadline for Form 1 insurance registration |
| Applicant data | Kept with consent; HR can erase on request | Recruiting (`003_recruiting.sql`) | Retention period for rejected applicants under Law 151/2020 |
| Resignation notice | The employee picks a last day (not in the past); HR confirms it. No minimum notice is enforced | Resignations (`resignations.module.ts`) | Notice period under Law 14/2025 and what happens if it is not served |
| Location and selfie at check-in | Asked once on a consent screen; declining leaves QR check-in. Location is read only when punching. Selfies are seen by HR, the manager and the employee, and deleted after 90 days | Attendance (`006_attendance_consent.sql`) | Whether consent is the right legal basis under Law 151/2020 (an employee may not feel free to refuse), and whether a selfie counts as biometric data |
| Audit log and data export | Pay changes, payroll approvals, settings and exports are logged and can't be edited; employees can download their data as JSON | `008_audit_and_encryption.sql`, `GET employees/:id/export` | How long to keep the log; whether the export format and response time meet Law 151/2020 and its 2025 regulations |
| Shift limits | Warnings (not blocks) above 8 working hours a day, 10 hours on site, 48 hours a week, a break under 1 hour, no weekly rest, 7 days in a row | `schedule-rules.ts` | Exact limits and exceptions under Labour Law 14/2025 (shift work, Ramadan hours) |
| Night hours | 19:00 – 07:00, company can change it | Company setting `nightStart` / `nightEnd` | Legal definition of night work for the +70% premium |
| Work on a public holiday | Paid as rest-day overtime (+100%) for every hour worked | Schedule (`schedule.service.ts`) | Whether the law asks for double pay for the whole day, or a day off in lieu |
| Absence deduction | Off by default; when on, one daily wage per working day with no check-in and no leave | Company setting `deductAbsence` | Whether a deduction needs an investigation or warning first (disciplinary rules) |
| Islamic holiday dates | Estimated for 2026–2027 and marked tentative; HR confirms them | `egypt-holidays.ts` | Dates follow each year's Prime Minister decree |
| Penalty limits | Warning if the employee was not heard; at most 5 days' wage deducted in a month | `deduction-rules.ts` | Confirm the article in Law 14/2025 (Law 12/2003 had art. 61), the list of penalties per offence, and the deadline to apply one |
| Loan instalments | Warning above 10% of the monthly wage; never below zero net | `deduction-rules.ts` | Exact limit under Law 14/2025 (Law 12/2003 art. 43 had 10%), and whether advances follow the same rule |
| Tax treatment of penalties and loans | Taken after tax; they do not lower taxable income | Payroll (`payroll.service.ts`) | Whether disciplinary deductions reduce taxable salary |
| Annual raise | Minimum 3% of the insurable wage (within the insurance limits) after one year of service; added to basic | Rule pack `annualRaise`, `salaries.module.ts` | Due date (hire anniversary or a fixed date), whether the base is the capped insurable wage, and exemptions for companies in difficulty |
| Insurance and tax files | CSV with our own columns | `payroll.service.ts` | The exact upload layout of the NOSI portal (Form 2) and the Tax Authority's quarterly salary return (Form 4) |
| Maternity leave | 120 calendar days, women only, up to 3 times in the employee's service; paid as normal (no pay deduction) | `leave-rules.ts` | Minimum service (Law 12/2003 had 10 months), whether 3 times is per employer, and who pays (insurance or employer) |
| Hajj leave | 30 calendar days, once, after 5 years of service, paid | `leave-rules.ts` | Exact days and service condition in Law 14/2025; whether Umrah counts |
| Exam leave | Allowed with a reason, deducted from nothing, paid | Leave (`leave.service.ts`) | Which exams qualify, the yearly cap, and proof required |
| Probation | Warning above 3 months and for a second probation with the same employer | Contracts (`contracts.module.ts`) | Confirm both under Law 14/2025 |
| Fixed-term renewal | Warning when a fixed-term contract follows another | Contracts (`contracts.module.ts`) | When renewals turn a contract indefinite, and the notice before a fixed term ends |
| Contract template | Arabic contract printed from the employee record (parties, term, pattern, probation, pay, general terms) | `contracts.module.ts` | Mandatory clauses and the number of copies; whether the Labour Office form is required |
| HR letters | Salary certificate, employment letter, experience certificate in Arabic or English with a reference number | `requests.module.ts` | Wording banks and embassies expect; whether an experience certificate must be issued on request at no charge |
| Asset acknowledgement | The employee confirms receipt in the app (time stamped); the return condition is recorded | Assets (`012_contracts_assets_requests.sql`) | Whether an in-app confirmation is enough as a signature, and whether a lost or damaged item can be deducted from pay |
| Two-level leave approval | Optional: manager first, then HR; off by default | Company setting `leaveHrApproval` | Whether the law or internal rules require HR sign-off for some leave types (sick, maternity) |
| Pay range on job ads | Optional per job, hidden by default | Recruiting (`013_requisitions_push.sql`) | Any rule on stating pay in job ads, and non-discrimination wording in ads under Law 14/2025 |
| Push notifications | Titles and short bodies (names, dates, request type) shown on the phone's lock screen | `notifications.service.ts` | Whether names and leave details on a lock screen are acceptable under Law 151/2020, or bodies should be hidden |
| Subscriptions and invoices | 14% VAT on every invoice; invoices queued for the ETA e-invoice system | Billing (`014_billing.sql`) | Basma's own VAT and e-invoice registration; whether the invoice layout meets ETA's B2B requirements |
| Read-only after non-payment | After 7 days of grace the account cannot be changed; data is kept | `SubscriptionGuard` | Whether blocking attendance and payroll changes conflicts with the customer's duties to its staff; notice periods in the terms of service |
| Saved cards | Paymob card tokens (not card numbers) stored encrypted for automatic renewal | Billing | Consent wording for automatic renewal; CBE rules on recurring card charges |
| Employee documents | ID copies and certificates are stored encrypted in the file store (a server volume or a bucket); HR and the employee see them, managers do not | Documents (`005_self_service.sql`) | Retention after the employee leaves; whether ID copies count as sensitive data under Law 151/2020 |
| Performance reviews | Yearly or half-yearly cycles; manager rates 1-5 per criterion; the employee sees the result once HR shares it and confirms reading it (not agreement) | Reviews (`016_performance_reviews.sql`) | Whether Law 14/2025 requires a yearly performance report, how it can be used for raises, promotion or dismissal for poor performance, the employee's right to object, and how long reviews are kept |
| Daily reports | Employees write what they did each day; the manager and HR read them | Daily reports (`015_job_roles_daily_reports.sql`) | Whether daily work reports count as monitoring that needs to be stated in the contract or work regulations, and how long to keep them under Law 151/2020 |
| Privacy policy and terms of service | Draft pages at `/privacy` and `/terms`, written from what the system does; the owner ticks a box at sign-up and the version and time are kept on the company | `apps/web/src/app/marketing/legal-text.ts`, `019_terms_acceptance.sql` | The full wording; Basma's legal name, registration and address; where data is hosted and any cross-border transfer permit under Law 151/2020; Basma's licence from the Personal Data Protection Centre; the liability cap, refunds and jurisdiction clauses; how to ask existing companies to accept a new version |
| Backups and error reports | Daily encrypted backups of the database and files, kept 14 days on the server and copied to a bucket; errors go to Sentry with technical details and a user id only | `infra/backup`, `apps/api/src/monitoring` | Where the backup bucket and Sentry may be located (cross-border transfer under Law 151/2020); how long backups may keep data of employees who left or were erased |
