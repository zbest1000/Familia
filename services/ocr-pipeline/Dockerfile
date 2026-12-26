# syntax=docker/dockerfile:1.7
# OCR pipeline worker — multi-stage build.
#
# Stage 1 (builder): cairo/pango/jpeg/gif/rsvg headers and a compiler, so
# node-canvas can build where it has no prebuilt binary. We copy the entire
# monorepo workspace to honour pnpm workspace links, build, then prune to a
# deployable subtree via `pnpm deploy`.
#
# Stage 2 (runtime): only the runtime native libs (no headers, no compiler)
# and the deployed subtree.

FROM node:22-bookworm-slim AS base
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

# canvas (and sharp, if we add it later) need these native libs
RUN apt-get update && apt-get install -y --no-install-recommends \
    build-essential \
    libcairo2-dev \
    libjpeg-dev \
    libpango1.0-dev \
    libgif-dev \
    librsvg2-dev \
    libpixman-1-dev \
    pkg-config \
    python3 \
  && rm -rf /var/lib/apt/lists/*

WORKDIR /repo

# Copy lockfile + workspace manifest first for better layer caching
COPY pnpm-lock.yaml pnpm-workspace.yaml package.json .npmrc turbo.json tsconfig.base.json ./
COPY apps/api/package.json ./apps/api/
COPY apps/web/package.json ./apps/web/
COPY apps/mobile/package.json ./apps/mobile/
COPY packages ./packages
COPY services ./services
COPY tools ./tools

# Install all workspace deps (we need workspace:* links resolved before build)
# The pnpm store also keeps the engine that Prisma's install script picked. Images
# without OpenSSL get another engine, so they must not share this cache.
RUN --mount=type=cache,id=pnpm-openssl,target=/pnpm/store pnpm install --frozen-lockfile

# The worker uses the API's database schema. The build needs the generated
# client's types.
COPY apps/api/prisma ./apps/api/prisma
RUN pnpm --filter @familia/api prisma:generate

# Build the OCR worker + its workspace deps
RUN pnpm --filter @familia/service-ocr-pipeline... build

# Produce a self-contained deploy directory with only what the worker needs.
# This is a fresh install, so its Prisma client is not generated yet.
RUN --mount=type=cache,id=pnpm-openssl,target=/pnpm/store \
  pnpm --filter @familia/service-ocr-pipeline deploy --prod /deploy

# Generate the client that ships. Prisma writes it to the node_modules nearest
# to the schema, so the schema must sit inside /deploy.
RUN mkdir -p /deploy/prisma \
  && cp apps/api/prisma/schema.prisma /deploy/prisma/ \
  && pnpm --filter @familia/api exec prisma generate --schema=/deploy/prisma/schema.prisma

# Fail here, not in production, if either engine is for another OpenSSL version
RUN ls /deploy/node_modules/.pnpm/@prisma+engines@*/node_modules/@prisma/engines/schema-engine-*-openssl-3.0.x \
  /deploy/node_modules/.pnpm/@prisma+client@*/node_modules/.prisma/client/libquery_engine-*-openssl-3.0.x.so.node

# ───────────────────────── runtime ─────────────────────────
FROM base AS runtime

# Runtime native libs only (no -dev packages, no compiler)
RUN apt-get update && apt-get install -y --no-install-recommends \
    libcairo2 \
    libjpeg62-turbo \
    libpango-1.0-0 \
    libpangocairo-1.0-0 \
    libgif7 \
    librsvg2-2 \
    libpixman-1-0 \
    tini \
  && rm -rf /var/lib/apt/lists/*

# Uploads without S3, shared with the API, which runs as the same user
RUN install -d -o node -g node -m 0750 /var/familia/uploads /var/cache/tesseract

# Pull only the deploy bundle from the builder
COPY --from=build /deploy /app

# tesseract.js keeps its downloaded language model in the working directory
WORKDIR /var/cache/tesseract

# Run as non-root
USER node

ENV NODE_ENV=production \
    NODE_OPTIONS="--enable-source-maps"

# tini PID 1 → clean signal handling for SIGTERM during pod eviction
ENTRYPOINT ["/usr/bin/tini", "--"]
CMD ["node", "/app/dist/index.js"]
