# Daily encrypted backups of the database and uploaded files (see backup.sh, restore.sh).
FROM postgres:17-alpine
RUN apk add --no-cache aws-cli openssl tzdata
COPY --chmod=755 backup.sh /usr/local/bin/backup
COPY --chmod=755 restore.sh /usr/local/bin/restore
COPY --chmod=755 schedule.sh /usr/local/bin/schedule
ENV TZ=Africa/Cairo \
    BACKUP_SCHEDULE="0 3 * * *"
CMD ["schedule"]
