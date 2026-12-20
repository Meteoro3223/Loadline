# Production image for the Loadline demo (P3-T4): one deployable unit where
# Express serves the API and the built web app, with Prisma migrations run
# at startup. Built for Railway Free (ADR-0010) but nothing here is
# Railway-specific: any Docker host plus a Postgres DATABASE_URL works.

FROM node:24-alpine AS base
# Prisma engines need OpenSSL on Alpine.
RUN apk add --no-cache openssl
RUN corepack enable && corepack prepare pnpm@11.9.0 --activate
WORKDIR /app

# --- Build stage: install everything, generate the Prisma client, compile
# --- core/shared/web/api, then extract a production-only deploy tree.
FROM base AS build

# Manifests first so the install layer is cached until dependencies change.
# The Prisma schema is needed early: the api postinstall generates the client.
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY apps/api/package.json apps/api/package.json
COPY apps/web/package.json apps/web/package.json
COPY packages/core/package.json packages/core/package.json
COPY packages/shared/package.json packages/shared/package.json
COPY apps/api/prisma apps/api/prisma
RUN pnpm install --frozen-lockfile

COPY . .
RUN pnpm --filter @loadline/api exec prisma generate --schema prisma/schema.prisma
RUN pnpm build
# Production-only tree for the api package (workspace deps included, dev
# dependencies left behind). --legacy: this workspace does not use injected
# workspace packages, which pnpm deploy otherwise requires since v10.
RUN CI=true pnpm --filter @loadline/api deploy --prod --legacy /prod/api
# Make sure the generated client exists in the deploy tree even if a
# postinstall script was skipped along the way.
RUN cd /prod/api && node node_modules/prisma/build/index.js generate --schema prisma/schema.prisma

# --- Runtime stage: the deploy tree plus the web build, nothing else.
FROM node:24-alpine AS runtime
RUN apk add --no-cache openssl
ENV NODE_ENV=production
# Express serves the SPA from here (see docs/deployment.md).
ENV WEB_DIST_PATH=/app/web-dist
WORKDIR /app

COPY --from=build --chown=node:node /prod/api ./
COPY --from=build --chown=node:node /app/apps/web/dist ./web-dist
COPY --chown=node:node scripts/start-production.sh ./start-production.sh

USER node
# Railway injects PORT; 8080 is only the documented default for other hosts.
EXPOSE 8080
CMD ["sh", "start-production.sh"]
