# Basma design (source of truth for the UI)

This folder is the real design for Basma, exported from the design canvas
(https://claude.ai/artifact/V638SaYi26icv4NoSJ49q6). Build the Angular web app
and the React Native app to match these screens.

## What is here

- `tokens.json`: the design system (colors for light and dark, type scale,
  spacing, radius, shadows). Each color has a `usage` note. Turn these into
  CSS variables (web) and a theme object (mobile). Do not hard-code colors.
- `screens/`: 94 screens as self-contained HTML files with inline styles.
  Open any file in a browser to see the screen at real size.
  Read the markup to get exact layout, spacing, colors and copy.

| Folder | Screens | Build in |
|---|---|---|
| `01-web-hr-egypt-new` | Hiring (jobs, pipeline, candidate, offer), new hire onboarding, assets, offboarding, Egypt payroll, payroll files, company settings (Egypt), rules admin | `apps/web` |
| `02-web-hr` | Login, dashboard, employees, attendance, leave, payroll, approvals, performance, settings | `apps/web` |
| `03-web-business` | Clients (CRM), invoices, inventory, tasks, projects, chat. Later phase, after HR | `apps/web` |
| `04-mobile-employee` | Employee app: login, home, check-in, requests, payslip (Egypt), onboarding, resignation, profile, language, consent | `apps/mobile` |
| `05-mobile-manager` | Manager app: approvals, team, attendance | `apps/mobile` |
| `06-website` | Marketing site and the public careers page (`/jobs/:company`) | `apps/web` |
| `08-components` | Web sidebar and mobile tab bar (shared shells) | both |

Files ending in `-EN` are the English versions. All other files are Arabic.

## Rules

- **Arabic first, RTL.** `dir="rtl"` by default. English is LTR. Switching
  language flips the layout. Use logical CSS properties
  (`margin-inline-start`, `padding-inline-end`, `inset-inline-start`).
- **Font:** Readex Pro (Google Fonts) for Arabic and Latin.
- **Money:** EGP, formatted like the screens (`23,457.16 ج.م`).
- **Egypt only** for now. Ignore any riyal/Saudi text.
- Payroll numbers in the screens come from `libs/payroll-eg`. Show values
  from the API, never recompute them in the UI.
- Links inside the HTML files (`*.dc.html`) point to the design canvas.
  They are not app routes.
