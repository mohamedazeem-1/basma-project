# syntax=docker/dockerfile:1
# Basma website, served by Caddy with automatic HTTPS. Caddy also forwards /api and /health to
# the API container, so the site and the API share one address. Build from the repository root:
#   docker build -f apps/web/Dockerfile -t basma-web .

FROM node:24-alpine AS build
WORKDIR /repo
COPY package.json package-lock.json ./
COPY libs/payroll-eg/package.json libs/payroll-eg/
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
COPY apps/mobile/package.json apps/mobile/
RUN npm ci --workspace=@basma/web --ignore-scripts
COPY apps/web apps/web
RUN npm run build --workspace=@basma/web

FROM caddy:2-alpine
COPY infra/caddy/Caddyfile /etc/caddy/Caddyfile
COPY infra/caddy/start.sh /usr/local/bin/start-web
COPY --from=build /repo/apps/web/dist/web/browser /srv
CMD ["sh", "/usr/local/bin/start-web"]
