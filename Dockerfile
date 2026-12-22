# syntax=docker/dockerfile:1.7
# Image của Taskeo (T098). Ba đích: `runner` (app, mặc định), `migrator` (chạy migration một lần rồi thoát)
# và `backup` (pg_dump định kỳ, T100).
# Debian slim (không Alpine): engine của Prisma cần OpenSSL / glibc, đỡ phải khai binaryTargets riêng.

FROM node:24-bookworm-slim AS base
ENV NEXT_TELEMETRY_DISABLED=1
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates && rm -rf /var/lib/apt/lists/*
WORKDIR /app

# Cài dependency theo lockfile; `postinstall` chạy `prisma generate` nên cần schema.
FROM base AS deps
COPY package.json package-lock.json ./
COPY prisma ./prisma
RUN npm ci

FROM deps AS builder
COPY . .
# Biến `NEXT_PUBLIC_*` được nhúng vào bundle lúc build, nên phải truyền ở đây (đổi thì build lại image).
ARG NEXT_PUBLIC_APP_ENV=production
ARG NEXT_PUBLIC_SENTRY_DSN=
ARG NEXT_PUBLIC_VERCEL_GIT_COMMIT_SHA=
ENV NEXT_PUBLIC_APP_ENV=$NEXT_PUBLIC_APP_ENV \
    NEXT_PUBLIC_SENTRY_DSN=$NEXT_PUBLIC_SENTRY_DSN \
    NEXT_PUBLIC_VERCEL_GIT_COMMIT_SHA=$NEXT_PUBLIC_VERCEL_GIT_COMMIT_SHA \
    BUILD_STANDALONE=1
# Token Sentry đi qua BuildKit secret: không nằm trong layer hay `docker history`. Không có thì bỏ qua source map.
RUN --mount=type=secret,id=sentry_auth_token \
    SENTRY_AUTH_TOKEN="$(cat /run/secrets/sentry_auth_token 2>/dev/null || true)" npm run build

# Chạy `db:check` rồi `prisma migrate deploy`, giống build Production trên Vercel. Chỉ cài CLI Prisma (đúng phiên bản
# trong lockfile) để image nhỏ, không kéo toàn bộ dependency của app.
FROM base AS migrator
ENV NODE_ENV=production
COPY package-lock.json /tmp/package-lock.json
RUN npm install --no-save --no-package-lock \
    "prisma@$(node -p "require('/tmp/package-lock.json').packages['node_modules/prisma'].version")" \
    && rm /tmp/package-lock.json && npm cache clean --force
COPY prisma ./prisma
COPY scripts/check-migrations.mjs ./scripts/
COPY src/core/ops/migration-safety.mts ./src/core/ops/
USER node
CMD ["sh", "-c", "node scripts/check-migrations.mjs && node node_modules/prisma/build/index.js migrate deploy"]

# Backup database định kỳ (T100): client Postgres cùng phiên bản với server + rclone để chép ra ngoài máy.
FROM postgres:17-alpine AS backup
RUN apk add --no-cache rclone && mkdir -p /backups && chown postgres:postgres /backups
COPY --chmod=755 docker/backup.sh /usr/local/bin/backup.sh
USER postgres
ENTRYPOINT ["backup.sh"]
HEALTHCHECK --interval=10m --timeout=10s --start-period=5m CMD ["backup.sh", "healthy"]

FROM base AS runner
ENV NODE_ENV=production \
    HOSTNAME=0.0.0.0 \
    PORT=3000
# `standalone` chỉ gồm file server cần; `public/` và `.next/static` phải chép riêng.
COPY --from=builder --chown=node:node /app/.next/standalone ./
COPY --from=builder --chown=node:node /app/.next/static ./.next/static
COPY --from=builder --chown=node:node /app/public ./public
USER node
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD ["node", "-e", "fetch('http://127.0.0.1:3000/privacy').then((r) => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"]
CMD ["node", "server.js"]
