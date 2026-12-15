#!/bin/sh
# Puts the site's real address (SITE_URL, e.g. https://basma-web.onrender.com) in the pages search
# engines and link previews read, as infra/caddy/start.sh does on a server. Argument: the built site.
set -eu
DIR="$1"
[ -n "${SITE_URL:-}" ] || { echo "SITE_URL is not set; the pages keep https://basma.app."; exit 0; }
URL="${SITE_URL%/}"
for f in index.html robots.txt sitemap.xml; do
  [ -f "$DIR/$f" ] && sed -i "s#https://basma\.app#${URL}#g" "$DIR/$f"
done
echo "Site address set to $URL"
