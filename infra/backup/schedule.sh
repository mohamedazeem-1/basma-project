#!/bin/sh
# Runs `backup` at BACKUP_SCHEDULE (cron syntax, Cairo time) with this container's settings.
set -eu
: "${BACKUP_PASSPHRASE:?Set BACKUP_PASSPHRASE}"
mkdir -p /backups
umask 077
# Cron jobs start with an empty environment; hand them ours, safely quoted.
export -p | grep -E '^export (PG[A-Z]*|BACKUP_[A-Z0-9_]*|TZ)=' > /etc/backup.env
echo "$BACKUP_SCHEDULE . /etc/backup.env && /usr/local/bin/backup > /proc/1/fd/1 2>&1" | crontab -
echo "backups scheduled: $BACKUP_SCHEDULE ($TZ), kept ${BACKUP_KEEP_DAYS:-14} days${BACKUP_S3_BUCKET:+, copied to $BACKUP_S3_BUCKET}"
exec crond -f -l 8
