# syntax=docker/dockerfile:1.7
# API service — multi-stage build.
#
# Stage 1 (builder): Node + pnpm, install all workspace deps so workspace:*
# links resolve, run prisma generate (which downloads the native query engine
# that matches the OpenSSL it finds, so both stages share one base with it),
# build the API and its workspace dependencies. Then `pnpm deploy` produces
# a self-contained subtree with only what the API needs at runtime.
#
# Stage 2 (runtime): the same base with the deploy bundle. Migrations run as
# a separate K8s Job (deploy/k8s/10-migrate-job.yaml), not at boot — the
# container boots straight into the Nest server.

FROM node:22.24.0-bookworm-slim AS base
ENV PNPM_HOME="/pnpm"
ENV PATH="$PNPM_HOME:$PATH"
RUN corepack enable && corepack prepare pnpm@9.12.0 --activate
# Prisma picks its engine by the OpenSSL version, so build and runtime share this
RUN apt-get update && apt-get install -y --no-install-recommends \
    openssl \
    ca-certificates \
  && rm -rf /var/lib/apt/lists/*

# ───────────────────────── builder ─────────────────────────
FROM base AS build
WORKDIR /repo

# Workspace metadata layer (cached unless lockfile or workspace shape changes)
COPY pnpm-lock.yaml pnpm-workspace.yaml package.json .npmrc turbo.json tsconfig.base.json ./
COPY apps/api/package.json ./apps/api/
COPY apps/web/package.json ./apps/web/
COPY apps/mobile/package.json ./apps/mobile/
COPY packages ./packages
# What we changed in packages of others. The lockfile needs it.
COPY patches ./patches
COPY services ./services
COPY tools ./tools

# Install with frozen lockfile so the build is reproducible
# The pnpm store also keeps the engine that Prisma's install script picked. Images
# without OpenSSL get another engine, so they must not share this cache.
RUN --mount=type=cache,id=pnpm-openssl,target=/pnpm/store pnpm install --frozen-lockfile

# Copy API source after deps so changes here don't bust the install layer
COPY apps/api ./apps/api

# The build needs the generated client's types
RUN pnpm --filter @familia/api prisma:generate

# Build API and its workspace deps
RUN pnpm --filter @familia/api... build

# Produce a self-contained subtree with only prod deps. This is a fresh install,
# so its Prisma client is not generated yet.
RUN --mount=type=cache,id=pnpm-openssl,target=/pnpm/store \
  pnpm --filter @familia/api deploy --prod /deploy

# Generate the client that ships. Prisma writes it to the node_modules nearest
# to the schema, so this must use the copy inside /deploy.
RUN pnpm --filter @familia/api prisma generate --schema=/deploy/prisma/schema.prisma

# Fail here, not in production, if either engine is for another OpenSSL version
RUN ls /deploy/node_modules/.pnpm/@prisma+engines@*/node_modules/@prisma/engines/schema-engine-*-openssl-3.0.x \
  /deploy/node_modules/.pnpm/@prisma+client@*/node_modules/.prisma/client/libquery_engine-*-openssl-3.0.x.so.node

# ───────────────────────── runtime ─────────────────────────
FROM base AS runtime
WORKDIR /app

# curl for healthcheck, tini for clean signal handling on pod eviction
RUN apt-get update && apt-get install -y --no-install-recommends \
    curl \
    tini \
  && rm -rf /var/lib/apt/lists/*

# Includes prisma/ (schema + migrations) and the Prisma CLI for the migration Job
COPY --from=build /deploy ./

# CHECKPOINT_DISABLE: the migration Job starts Prisma, which would report to its maker
ENV NODE_ENV=production \
    CHECKPOINT_DISABLE=1 \
    PORT=3000 \
    NODE_OPTIONS="--enable-source-maps"

EXPOSE 3000
USER node

HEALTHCHECK --interval=15s --timeout=3s --start-period=10s --retries=3 \
  CMD curl -fsS http://localhost:3000/health/live || exit 1

ENTRYPOINT ["/usr/bin/tini","--"]
CMD ["node","dist/main.js"]
