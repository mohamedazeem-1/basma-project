# syntax=docker/dockerfile:1
# Basma API. Build from the repository root:
#   docker build -f apps/api/Dockerfile -t basma-api .
# On start it applies database migrations, loads the Egypt rule pack (never changes existing rows),
# moves any files still inside the database to the file store, and then serves on port 3000.
# Set RUN_MIGRATIONS=false to skip the first three.

FROM node:24-alpine AS deps
WORKDIR /repo
# Every workspace's package.json, so the lockfile matches; only the API's packages are installed.
COPY package.json package-lock.json ./
COPY libs/payroll-eg/package.json libs/payroll-eg/
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
COPY apps/mobile/package.json apps/mobile/

FROM deps AS build
RUN npm ci --workspace=@basma/api --workspace=@basma/payroll-eg --include-workspace-root --ignore-scripts
COPY tsconfig.base.json ./
COPY libs/payroll-eg libs/payroll-eg
COPY apps/api apps/api
RUN npm run build --workspace=@basma/api

FROM deps AS prod-deps
RUN npm ci --workspace=@basma/api --workspace=@basma/payroll-eg --omit=dev --ignore-scripts && npm cache clean --force

FROM node:24-alpine
ENV NODE_ENV=production \
    PORT=3000 \
    RUN_MIGRATIONS=true
WORKDIR /repo
COPY --from=prod-deps /repo/node_modules node_modules
COPY --from=prod-deps /repo/package.json ./
COPY --from=build /repo/libs/payroll-eg/package.json libs/payroll-eg/
COPY --from=build /repo/libs/payroll-eg/dist libs/payroll-eg/dist
COPY --from=build /repo/apps/api/package.json apps/api/
COPY --from=build /repo/apps/api/dist apps/api/dist
COPY apps/api/migrations apps/api/migrations
WORKDIR /repo/apps/api
# Uploaded files when FILES_PROVIDER=disk (a volume in docker-compose.prod.yml).
RUN mkdir -p /data/files && chown node:node /data/files
ENV FILES_DIR=/data/files
USER node
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=40s --retries=3 \
  CMD wget -qO- http://127.0.0.1:3000/health >/dev/null || exit 1
CMD ["sh", "-c", "if [ \"$RUN_MIGRATIONS\" = true ]; then node dist/db/migrate.js && node dist/db/seed.js && node dist/db/move-files.js; fi && exec node dist/main.js"]
