# Deploying Basma

One server runs everything with Docker Compose: PostgreSQL, the API, the website behind Caddy
(which gets and renews the HTTPS certificate by itself), and a job that backs everything up daily. The website and the API share one address:
`https://<domain>/` is the site and `https://<domain>/api/v1` the API, so there is no CORS between
them and Paymob's callback goes to the same address.

## What you need

- A Linux server (Ubuntu 24.04 or similar) with **2 vCPU, 4 GB RAM and 40 GB disk** to start,
  Docker Engine and the Compose plugin installed, and ports 80 and 443 open.
  Under Law 151/2020 the server's country matters: see `docs/legal-review.md`.
- A domain whose DNS **A record** points at the server.
- The accounts whose keys go in the settings: Resend (email), Paymob (payments), Expo (phone
  notifications), a storage bucket in another place for backups (Cloudflare R2 or Backblaze B2),
  Sentry (error alerts), an uptime monitor, and optionally Twilio (SMS sign-in).

## First deploy

```bash
git clone https://github.com/mohamedazeem-1/basma-project.git basma && cd basma
cp deploy/production.env.example deploy/.env
nano deploy/.env        # fill in every value; generate secrets with openssl as the file says
                        # (avoid $ in values: Docker Compose reads it as a variable)
docker compose -f docker-compose.prod.yml --env-file deploy/.env up -d --build
docker compose -f docker-compose.prod.yml --env-file deploy/.env logs -f api
```

On start the API applies the database migrations, loads the Egypt rule pack, checks its settings
and refuses to start if any is missing or still an example (the log lists every problem at once).
Then create the first Basma staff account for the admin panel:

```bash
docker compose -f docker-compose.prod.yml --env-file deploy/.env exec api node dist/db/create-admin.js you@example.com "Your Name"
```

It prints a one-time password and a two-factor key for an authenticator app; the admin panel is
at `https://<domain>/admin`.

## Updating

```bash
git pull
docker compose -f docker-compose.prod.yml --env-file deploy/.env up -d --build
```

Migrations run on the API's start. Sessions survive an update (the token secret is unchanged).

## Keep safe outside the server

- `deploy/.env`, above all **`DATA_ENCRYPTION_KEY`**: without it, national IDs, bank accounts,
  selfies and documents cannot be read again, even from a backup. Never change it on a database
  that already has data.
- **`BACKUP_PASSPHRASE`**: every backup is encrypted with it; without it a backup cannot be
  opened. A backup needs both this and `DATA_ENCRYPTION_KEY`.

## Uploaded files

Selfies, documents and CVs are encrypted by the API and kept outside the database:

- `FILES_PROVIDER=disk` (default): the `files` Docker volume. The backup job copies it.
- `FILES_PROVIDER=s3`: a bucket (`S3_*` settings). Then the bucket keeps the files and the backups
  hold only the database, so turn on the bucket's versioning or its own backup.

Files still inside the database from before move out by themselves when the API starts
(`move-files`). A file is deleted a few minutes after its row (the 90-day selfie purge included).

## Backups

The `backup` container runs every day at 03:00 Cairo time (`BACKUP_SCHEDULE`). Each backup is one
archive of the database and the uploaded files, encrypted with `BACKUP_PASSPHRASE`, kept on the
server for `BACKUP_KEEP_DAYS` days and, with `BACKUP_S3_BUCKET` set, copied to a bucket.

- **Copy them off the server.** A backup on the same disk is lost with the server. Use a bucket
  at another provider, with keys allowed to write only, and a lifecycle rule that deletes copies
  after, say, 90 days.
- **Know when one is missing.** Create a check on healthchecks.io (free), put its ping URL in
  `BACKUP_HEALTHCHECK_URL`, and it emails you when a day passes without a backup.
- Run one now: `docker compose -f docker-compose.prod.yml --env-file deploy/.env exec backup backup`
- List them: `docker compose -f docker-compose.prod.yml --env-file deploy/.env exec backup ls -lh /backups`

### Restoring

This **replaces** the database and the files with the backup's. On a new server, deploy first
(same `deploy/.env`, above all the same `DATA_ENCRYPTION_KEY`), and if the backup is only in the
bucket, put it in the `backups` volume (for example with `docker compose cp`).

```bash
docker compose -f docker-compose.prod.yml --env-file deploy/.env stop api
docker compose -f docker-compose.prod.yml --env-file deploy/.env run --rm backup restore basma-20261211-0300.tar.enc
docker compose -f docker-compose.prod.yml --env-file deploy/.env start api
```

Try a restore on a spare server once before launch and then every few months: a backup that was
never restored is a guess.

## Monitoring

- **Errors**: with `SENTRY_DSN` set (a free Sentry project), unexpected API errors, crashes, and
  errors in visitors' browsers and in the phone app reach Sentry, which emails you. Reports carry
  no request bodies, headers or query strings, and identify a user only by id. Without it they
  only go to the API's log (`docker compose … logs api`).
- **Is it up**: point an uptime monitor (UptimeRobot or Better Stack, free) at
  `https://<domain>/health`. It answers `{"status":"ok"}` only when the API can reach the database.
- **Backups**: `BACKUP_HEALTHCHECK_URL` above.
- **Disk**: the database, files and 14 days of backups share the disk; watch it from the hosting
  provider's panel.

## Settings the compose file fills in

`APP_URL`, `API_PUBLIC_URL` and `CORS_ORIGINS` become `https://<SITE_ADDRESS>`, the database
addresses point at the `db` container, `FILES_DIR` is the `files` volume, and `TRUST_PROXY=1` so rate limits see each visitor's IP
behind Caddy. Everything else comes from `deploy/.env`.

## The phone app

Store builds need the server's address:
`EXPO_PUBLIC_API_URL=https://<domain>/api/v1` and `EXPO_PUBLIC_WEB_URL=https://<domain>`.

## Checking it

- `https://<domain>/health` answers `{"status":"ok"}`.
- The site loads over HTTPS, and sign-up, sign-in and "forgot password" work.
- Sharing `https://<domain>` on WhatsApp shows the preview image.
- `exec backup backup` makes a backup, and it appears in the bucket.

## Continuous integration

`.github/workflows/ci.yml` runs on every push and pull request: payroll rules, every API test
against PostgreSQL, the website build, the phone app type check, and the three Docker images.
