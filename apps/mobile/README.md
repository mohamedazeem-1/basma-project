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
If Metro runs out of memory on a small machine, add `--max-workers 2`.

## Screens

| Route | Design (docs/design/screens) | Who |
|---|---|---|
| `/login` | 04-mobile-employee/01-login | everyone |
| `/` (Home) | 04-mobile-employee/02-home | everyone; check-in card for employees, team today for managers |
| `/scan` | 04-mobile-employee/04-checkin-qr | employees |
| `/attendance` | 04-mobile-employee/07-attendance-history | employees |
| `/requests`, `/leave-new` | 04-mobile-employee/08-leave-request, 09-balances, 11-requests | employees |
| `/approvals` | 05-mobile-manager/01-approvals (leave) | owner, hr, manager |
| `/pay` | 04-mobile-employee/10-payslip | employees (approved months only) |
| `/account`, `/language` | 04-mobile-employee/14-profile, 05-language | everyone |

Tabs that need an employee record are hidden for accounts without one (for example an owner who
isn't on the payroll).

## Check-in

- **GPS**: asks for location only at the moment of check-in, then sends `method: 'gps'` with
  the coordinates. The API decides whether that is inside the office geofence.
- **QR**: the office screen (web app, `/app/attendance/qr`) shows `basma:attendance:<token>`,
  and the code changes every 30 seconds. The app checks the prefix, strips it, and sends
  `method: 'qr', qrToken`.
- **Offline**: if the request can't reach the server, the punch is saved on the phone with its
  real time and a `clientRef` (`src/lib/punch.ts`). It goes to `POST /attendance/sync` when the
  app opens or comes back to the foreground. The `clientRef` makes resending safe, and the
  API checks a QR token against the time of the punch, not the time of the sync.

The access token is kept in the Keychain / Keystore (`expo-secure-store`). The web preview
uses `localStorage`, so use it for development only.

## Not yet

- Sign-in with phone number + SMS code (needs an SMS provider) and biometric unlock.
- Selfie with check-in, plus the consent screen (03-consent) that has to come before it.
- Push notifications (FCM), documents, onboarding tasks, resignation, salary certificates,
  payslip PDF.
- Manager screens beyond leave approvals (team attendance, delegation).
