#!/bin/sh
# One backup: the database (pg_dump) and the uploaded files, in one archive encrypted with
# BACKUP_PASSPHRASE. Kept in /backups for BACKUP_KEEP_DAYS days, and copied to an S3-compatible
# bucket when BACKUP_S3_BUCKET is set. Run by cron in the backup container, or by hand:
#   docker compose -f docker-compose.prod.yml --env-file deploy/.env exec backup backup
set -eu

: "${BACKUP_PASSPHRASE:?Set BACKUP_PASSPHRASE}"
KEEP_DAYS="${BACKUP_KEEP_DAYS:-14}"
STAMP="$(date +%Y%m%d-%H%M)"
NAME="basma-${STAMP}.tar.enc"
WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT

fail() {
  echo "backup failed: $1" >&2
  [ -n "${BACKUP_HEALTHCHECK_URL:-}" ] && wget -q -O /dev/null "${BACKUP_HEALTHCHECK_URL}/fail" || true
  exit 1
}

echo "backup ${STAMP}: database"
pg_dump --format=custom --no-owner --file="$WORK/database.dump" || fail "pg_dump"

echo "backup ${STAMP}: files"
if [ -d /files ]; then
  tar -C /files -cf "$WORK/files.tar" . || fail "files"
fi

echo "backup ${STAMP}: encrypting"
tar -C "$WORK" -cf - database.dump $( [ -f "$WORK/files.tar" ] && echo files.tar ) \
  | openssl enc -aes-256-cbc -pbkdf2 -iter 200000 -salt -pass env:BACKUP_PASSPHRASE -out "/backups/${NAME}.part" \
  || fail "encrypt"
mv "/backups/${NAME}.part" "/backups/${NAME}"
echo "backup ${STAMP}: $(du -h "/backups/${NAME}" | cut -f1) in /backups/${NAME}"

if [ -n "${BACKUP_S3_BUCKET:-}" ]; then
  echo "backup ${STAMP}: uploading to ${BACKUP_S3_BUCKET}"
  AWS_ACCESS_KEY_ID="${BACKUP_S3_ACCESS_KEY_ID:-}" AWS_SECRET_ACCESS_KEY="${BACKUP_S3_SECRET_ACCESS_KEY:-}" AWS_DEFAULT_REGION="${BACKUP_S3_REGION:-auto}" \
    aws s3 cp --only-show-errors ${BACKUP_S3_ENDPOINT:+--endpoint-url "$BACKUP_S3_ENDPOINT"} \
    "/backups/${NAME}" "s3://${BACKUP_S3_BUCKET}/${NAME}" || fail "upload"
fi

find /backups -name 'basma-*.tar.enc' -mtime "+${KEEP_DAYS}" -delete
find /backups -name '*.part' -mmin +600 -delete
[ -n "${BACKUP_HEALTHCHECK_URL:-}" ] && wget -q -O /dev/null "$BACKUP_HEALTHCHECK_URL" || true
echo "backup ${STAMP}: done"
