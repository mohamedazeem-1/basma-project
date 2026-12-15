# Basma for free: Render + Neon

No server and no payment card: the website and API run on [Render](https://render.com)'s free
plan, the database on [Neon](https://neon.com)'s free plan, and a free uptime monitor keeps the API
awake. Good for a trial with a few small companies. For more, move to a server ([deploy.md](deploy.md)):
the same code, and a database dump moves everything, files included.

## Limits to know

- **Database: 1 GB, including uploaded files** (`FILES_PROVIDER=database`). Selfies fill it fastest.
- **Neon compute: 100 CU-hours a month.** Basma lets the database sleep when nobody uses it
  (background jobs run hourly, the uptime ping does not touch the database). Set the compute size
  to 0.25 CU so a busy hour cannot use up the month.
- **Render's free API sleeps** after 15 minutes without visits and takes about a minute to wake.
  The uptime monitor below prevents that; 750 free hours a month cover one service.
- **No backups you can download** from Neon's free plan. Take a dump regularly (end of this page).
- Both run outside Egypt. Ask your lawyer before storing real employees' data (law 151 of 2020).
- No support or uptime promise from either service.

## 1. Neon (database)

1. Sign up at neon.com (GitHub or email). Create a project: Postgres 17, region **Frankfurt**
   (AWS eu-central-1, closest to Egypt and to Render's Frankfurt).
2. Project settings > Compute: size **0.25 CU**, scale to zero on.
3. Dashboard > **Connect**: copy the connection string (`postgresql://neondb_owner:...`), with
   **connection pooling off**. Keep it to paste into Render; do not share it.

## 2. Render (API and website)

1. Sign up at render.com with GitHub and allow it to read this repository.
2. **New > Blueprint**, pick the repository. Render reads [render.yaml](../render.yaml) and asks for:
   - `MIGRATION_DATABASE_URL`: the Neon connection string.
   - `APP_URL`, `API_PUBLIC_URL`, `CORS_ORIGINS` (API) and `SITE_URL` (website): the website's
     address, `https://basma-web.onrender.com`. If Render says the name is taken, it shows the
     address it gave instead; use that.
   - `CONTACT_EMAIL`: the address the website shows for contact.
3. Apply. The API's first start creates the tables in Neon.
4. If the API's address is not `https://basma-api.onrender.com`, open the website service >
   Redirects/Rewrites and change the `/api/*` rule to the API's real address.
5. API service > Environment: copy `DATA_ENCRYPTION_KEY` to a password manager. Without it, saved
   data cannot be read again, even from a dump.
6. Create the first admin-panel account from your own computer (Render's free plan has no shell),
   in this repository, with the same `MIGRATION_DATABASE_URL` and `DATA_ENCRYPTION_KEY` set:
   `npm run build -w @basma/api && npm run admin:create -w @basma/api -- you@example.com "Your Name"`.

## 3. UptimeRobot (keeps the API awake)

Sign up at uptimerobot.com (free), add an **HTTP(s)** monitor for
`https://basma-api.onrender.com/health/live`, every **5 minutes**. It also emails you when the
site is down.

## Backups

From any computer with PostgreSQL 17 tools (or Docker), monthly at least:

```sh
pg_dump --format=custom --file=basma-$(date +%F).dump "<the Neon connection string>"
```

Files are inside the dump, encrypted with `DATA_ENCRYPTION_KEY`. Keep dumps somewhere private.

## Moving to a server later

Restore the dump into the server's database (`pg_restore --no-owner`), set the same
`DATA_ENCRYPTION_KEY` and `FILES_PROVIDER=database`, and start as in deploy.md.
