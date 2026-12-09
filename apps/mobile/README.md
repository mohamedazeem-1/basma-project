# Basma Mobile (React Native · Expo)

One app for employees and managers. Arabic (RTL) by default. English (LTR) can be picked from
Account → Language, and the layout flips right away. Colours come from
`docs/design/tokens.json` (light and dark) in `src/lib/theme.ts`.

Expo SDK 58, Expo Router (file routes in `src/app`), TypeScript strict.

## Run it locally

Start the API first (see [`apps/api/README.md`](../api/README.md)), then from the repo root:

```bash
npm install
npm run start -w @basma/mobile          # scan the QR with Expo Go, or press a / i / w
npm run web -w @basma/mobile            # quick check in the browser (no camera/GPS there)
npm run typecheck -w @basma/mobile
```

The app calls `http://localhost:3000/api/v1` (iOS simulator, web) or `http://10.0.2.2:3000/api/v1`
(Android emulator). On a real phone, point it at your computer on the same Wi-Fi:

```bash
EXPO_PUBLIC_API_URL=http://192.168.1.20:3000/api/v1 npm run start -w @basma/mobile
```

For the web preview, add `http://localhost:8081` to `CORS_ORIGINS` in `apps/api/.env`.
The privacy policy and terms open on the website: set `EXPO_PUBLIC_WEB_URL` (for example
`https://basma.app`) in store builds; the default is `http://localhost:4200`.
If Metro runs out of memory on a small machine, add `--max-workers 2`.

## Screens

| Route | Design (docs/design/screens) | Who |
|---|---|---|
| `/login` | 04-mobile-employee/01-login: mobile number + SMS code, or email and password | everyone |
| `/` (Home) | 04-mobile-employee/02-home | everyone; check-in card for employees, team today for managers |
| `/consent` | 04-mobile-employee/03-consent (before the first GPS check-in; also from Account) | employees |
| `/selfie` | GPS check-in with a front-camera selfie | employees who agreed |
| `/scan` | 04-mobile-employee/04-checkin-qr | employees |
| `/attendance` | 04-mobile-employee/07-attendance-history | employees |
| `/requests`, `/leave-new` | 04-mobile-employee/08-leave-request, 09-balances, 11-requests | employees |
| `/approvals` | 05-mobile-manager/01-approvals (leave) | owner, hr, manager |
| `/leave-request/[id]` | 05-mobile-manager/02-request-detail: balance after, who else is off, comment | owner, hr, manager (the employee sees it read-only) |
| `/team` | 05-mobile-manager/06-team-attendance, any past day; call an absent person | owner, hr (everyone), manager (direct reports) |
| `/team-leaves` | 05-mobile-manager/07-team-leaves: this week and next, with a warning when 40% are off | owner, hr, manager |
| `/pay` | 04-mobile-employee/10-payslip, with a PDF to share or save | employees (approved months only) |
| `/notifications` | 04-mobile-employee/13-notifications (bell on Home with the unread count) | everyone |
| `/onboarding` | 04-mobile-employee/06-onboarding: upload documents, first-week steps | new hires (card on Home while tasks are open) |
| `/documents` | 04-mobile-employee/12-documents | employees |
| `/resign` | 04-mobile-employee/16-resign | employees |
| `/account`, `/language` | 04-mobile-employee/14-profile, 05-language; "A copy of my data" shares the JSON export (`expo-file-system` + share sheet) | everyone |

Tabs that need an employee record are hidden for accounts without one (for example an owner who
isn't on the payroll).

## Check-in

- **Consent**: the first tap on "Check in" opens the consent screen. Agreeing allows GPS
  check-in with a selfie; declining means QR only. The API refuses GPS punches without consent
  (`POST /attendance/consent`), and the answer is asked again if `CONSENT_VERSION` changes.
- **GPS**: asks for location only at the moment of check-in, then sends `method: 'gps'` with
  the coordinates. The API decides whether that is inside the office geofence.
- **Selfie**: check-in takes a front-camera photo, shrinks it to 640 px wide
  (`expo-image-manipulator`), sends the punch, then uploads the photo to
  `POST /attendance/selfie` with the punch's `clientRef`. If the photo upload fails the
  check-in still counts. Offline punches carry no photo; nothing is stored on the phone.
  The API deletes selfies after 90 days, and only HR, the employee's manager and the
  employee can open one.
- **QR**: the office screen (web app, `/app/attendance/qr`) shows `basma:attendance:<token>`,
  and the code changes every 30 seconds. The app checks the prefix, strips it, and sends
  `method: 'qr', qrToken`.
- **Offline**: if the request can't reach the server, the punch is saved on the phone with its
  real time and a `clientRef` (`src/lib/punch.ts`). It goes to `POST /attendance/sync` when the
  app opens or comes back to the foreground. The `clientRef` makes resending safe, and the
  API checks a QR token against the time of the punch, not the time of the sync.

Documents are picked with `expo-document-picker` (PDF, JPG or PNG, 8 MB) and sent as multipart
form data; the API checks the file's first bytes. The payslip PDF is built from HTML by
`expo-print` (the phone's web view shapes the Arabic) and handed to the share sheet
(`expo-sharing`). In the web preview it opens the browser's print dialog for the payslip only.

The access token is kept in the Keychain / Keystore (`expo-secure-store`). The web preview
uses `localStorage`, so use it for development only.

## Not yet

- Biometric unlock.
- Push notifications (FCM / APNs). Notifications are in the app only for now.
- Salary certificates.
- Manager screens for delegation, tasks and chat.

## Push notifications

The app registers for pushes after sign-in (`src/lib/push.ts`) and opens the right screen when a
push is tapped. Expo needs a project id for push tokens:

1. `npx eas init` (an Expo account) adds `extra.eas.projectId` to `app.json`.
2. Pushes do not work in Expo Go on Android; use a development build
   (`npx eas build --profile development`) on a real phone.
3. For Android, add the Firebase (FCM) credentials to the Expo project (`npx eas credentials`).

Without a project id the app simply skips push registration; notifications stay in the app.
