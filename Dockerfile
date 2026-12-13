# syntax=docker/dockerfile:1

FROM node:24-alpine AS base
RUN corepack enable
WORKDIR /app
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY apps/api/package.json apps/api/
COPY apps/payment-sim/package.json apps/payment-sim/
COPY apps/web/package.json apps/web/
COPY packages/shared/package.json packages/shared/

# API, worker, database setup and payment simulator share one image and differ only in the command.
# Node 24 runs TypeScript directly, so there is no build step. CI does the type checking.
FROM base AS node
RUN pnpm install --frozen-lockfile --prod --filter api... --filter payment-sim...
COPY packages/shared packages/shared
COPY apps/payment-sim apps/payment-sim
COPY apps/api apps/api
ENV NODE_ENV=production
USER node

FROM base AS web-build
RUN pnpm install --frozen-lockfile --filter web...
COPY tsconfig.base.json ./
COPY packages/shared packages/shared
COPY apps/web apps/web
RUN pnpm --filter web build

# The load balancer also serves the web app.
FROM nginx:1.29-alpine AS web
COPY infra/nginx.conf /etc/nginx/nginx.conf
COPY --from=web-build /app/apps/web/dist /usr/share/nginx/html
