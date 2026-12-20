# syntax=docker/dockerfile:1

# Production image for the Colyseus game server.
# The client is deployed separately (Vercel); this image only runs apps/server.
FROM node:22-bookworm-slim

ENV PNPM_HOME="/pnpm"
ENV PATH="$PNPM_HOME:$PATH"

RUN corepack enable && corepack prepare pnpm@12.15.0 --activate

WORKDIR /app

# Copy workspace manifests first so Docker can cache dependency installation.
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml tsconfig.base.json ./
COPY packages/shared/package.json packages/shared/
COPY apps/server/package.json apps/server/
COPY apps/client/package.json apps/client/

RUN pnpm install --frozen-lockfile --config.strict-dep-builds=false

# Runtime sources. The server runs through tsx because the shared package
# exports TypeScript sources in this monorepo.
COPY packages/shared packages/shared
COPY apps/server apps/server

ENV NODE_ENV=production
EXPOSE 2567

CMD ["pnpm", "--filter", "@mashro3/server", "start"]
