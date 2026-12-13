#!/bin/sh
# Puts the real address in the pages search engines and link previews read, then starts Caddy.
set -eu
ADDRESS="${SITE_ADDRESS:-localhost}"
case "$ADDRESS" in http://*|https://*) URL="$ADDRESS" ;; *) URL="https://$ADDRESS" ;; esac
sed -i "s#https://basma\.app#${URL}#g" /srv/index.html /srv/robots.txt /srv/sitemap.xml
exec caddy run --config /etc/caddy/Caddyfile --adapter caddyfile
