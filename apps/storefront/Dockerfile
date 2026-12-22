# syntax=docker/dockerfile:1.7
# Build from the repository root: docker build -f apps/storefront/Dockerfile -t zylvexa-storefront .
FROM node:22-alpine AS build
RUN corepack enable
WORKDIR /repo
# Rewrites are resolved at build time, so the internal API address is a build argument.
ARG API_INTERNAL_URL=http://api:4000
ENV API_INTERNAL_URL=$API_INTERNAL_URL NEXT_TELEMETRY_DISABLED=1
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml .npmrc ./
COPY packages ./packages
COPY apps/storefront ./apps/storefront
RUN pnpm install --frozen-lockfile --filter "@zylvexa/storefront..."
RUN pnpm --filter "@zylvexa/contracts" --filter "@zylvexa/shared-utils" build && pnpm --filter "@zylvexa/storefront" build

FROM node:22-alpine AS runtime
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 PORT=3000 HOSTNAME=0.0.0.0
WORKDIR /app
COPY --from=build --chown=node:node /repo/apps/storefront/.next/standalone ./
COPY --from=build --chown=node:node /repo/apps/storefront/.next/static ./apps/storefront/.next/static
COPY --from=build --chown=node:node /repo/apps/storefront/public ./apps/storefront/public
USER node
EXPOSE 3000
CMD ["node", "apps/storefront/server.js"]
