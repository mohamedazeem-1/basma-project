#!/bin/sh
# Restores a backup made by backup.sh: REPLACES the database and the uploaded files.
# Stop the API first so nothing writes meanwhile:
#   docker compose -f docker-compose.prod.yml --env-file deploy/.env stop api
#   docker compose -f docker-compose.prod.yml --env-file deploy/.env run --rm backup restore basma-20261211-0300.tar.enc
#   docker compose -f docker-compose.prod.yml --env-file deploy/.env start api
# The file name is one in /backups (download it there first if it only exists in the bucket).
set -eu

: "${BACKUP_PASSPHRASE:?Set BACKUP_PASSPHRASE}"
FILE="${1:?Which backup? e.g. restore basma-20261211-0300.tar.enc}"
case "$FILE" in /*) ;; *) FILE="/backups/$FILE" ;; esac
[ -f "$FILE" ] || { echo "No such backup: $FILE" >&2; exit 1; }
WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT

echo "decrypting $FILE"
openssl enc -d -aes-256-cbc -pbkdf2 -iter 200000 -pass env:BACKUP_PASSPHRASE -in "$FILE" | tar -C "$WORK" -xf -

echo "restoring the database"
# Database users are not in the dump. On a new server, create the API's user; the API sets its
# password from APP_DB_PASSWORD when it starts.
psql -v ON_ERROR_STOP=1 -q -c 'do $$ begin if not exists (select 1 from pg_roles where rolname = '"'basma_app'"') then create role basma_app login nosuperuser nobypassrls; end if; end $$;'
pg_restore --clean --if-exists --no-owner --single-transaction --dbname="$PGDATABASE" "$WORK/database.dump"

if [ -f "$WORK/files.tar" ]; then
  [ -d /files ] || { echo "Mount the files volume at /files to restore files." >&2; exit 1; }
  echo "restoring files"
  find /files -mindepth 1 -delete
  tar -C /files -xf "$WORK/files.tar"
  chown -R 1000:1000 /files
fi
echo "restore done"
