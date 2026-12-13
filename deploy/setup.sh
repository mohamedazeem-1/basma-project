#!/bin/sh
# Writes deploy/.env for a first launch: asks for the address and a contact email, and makes
# every password and key itself. Payments, email, SMS and the rest stay off until you add their
# keys to the file. Never overwrites an existing deploy/.env.
#
#   sh deploy/setup.sh                              asks for what it needs
#   sh deploy/setup.sh basma.example you@mail.com   no questions
set -eu
cd "$(dirname "$0")"

if [ -e .env ]; then
  echo "deploy/.env already exists; nothing was changed. Edit it by hand." >&2
  exit 1
fi
command -v openssl >/dev/null || { echo "Install openssl first (apt install openssl)." >&2; exit 1; }

SITE="${1:-}"
MAIL="${2:-}"
if [ -z "$SITE" ]; then
  echo "The website's address, e.g. basma.example (its DNS A record must point at this server)."
  echo "No domain yet? Use the server's IP like this: 203-0-113-10.sslip.io"
  printf 'Address: '
  read -r SITE
fi
SITE="$(printf '%s' "$SITE" | sed 's#^https\{0,1\}://##; s#/.*$##' | tr 'A-Z' 'a-z')"
printf '%s' "$SITE" | grep -Eq '^([a-z0-9]([a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}$' || { echo "\"$SITE\" is not a web address like basma.example." >&2; exit 1; }
if [ -z "$MAIL" ]; then
  printf 'Contact email shown on the website: '
  read -r MAIL
fi
printf '%s' "$MAIL" | grep -Eq '^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$' || { echo "\"$MAIL\" is not an email address." >&2; exit 1; }

umask 077
set_value() { # name value (the values made here never hold | or &)
  sed "s|^$1=.*|$1=$2|" .env.part > .env.next && mv .env.next .env.part
}
cp production.env.example .env.part
set_value SITE_ADDRESS "$SITE"
set_value CONTACT_EMAIL "$MAIL"
set_value POSTGRES_PASSWORD "$(openssl rand -hex 24)"
set_value APP_DB_PASSWORD "$(openssl rand -hex 24)"
set_value JWT_SECRET "$(openssl rand -hex 32)"
set_value DATA_ENCRYPTION_KEY "$(openssl rand -base64 32)"
set_value BACKUP_PASSPHRASE "$(openssl rand -hex 24)"
chmod 600 .env.part
mv .env.part .env

cat <<TEXT

deploy/.env is ready for https://$SITE

IMPORTANT: keep a copy of deploy/.env in a password manager, outside this server. Without its
DATA_ENCRYPTION_KEY and BACKUP_PASSPHRASE, saved data and backups cannot be opened again.

Start Basma:
  docker compose -f docker-compose.prod.yml --env-file deploy/.env up -d --build
TEXT
