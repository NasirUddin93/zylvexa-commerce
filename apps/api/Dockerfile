# syntax=docker/dockerfile:1.7
# Zylvexa API + worker image (same image, different command). Build from the repository root:
#   docker build -f apps/api/Dockerfile -t zylvexa-api .
FROM node:22-alpine AS base
RUN apk add --no-cache openssl && corepack enable
WORKDIR /repo

FROM base AS build
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml .npmrc ./
COPY packages ./packages
COPY apps/api ./apps/api
RUN pnpm install --frozen-lockfile --filter "@zylvexa/api..."
RUN pnpm --filter "@zylvexa/contracts" --filter "@zylvexa/shared-utils" build \
 && pnpm --filter "@zylvexa/api" build \
 && pnpm --filter "@zylvexa/api" deploy --prod --legacy /out \
 && cp -r apps/api/dist apps/api/prisma /out/ \
 && cd /out && node_modules/.bin/prisma generate

FROM node:22-alpine AS runtime
RUN apk add --no-cache openssl tini
ENV NODE_ENV=production
WORKDIR /app
COPY --from=build --chown=node:node /out ./
# Never run as root.
USER node
EXPOSE 4000
ENTRYPOINT ["/sbin/tini", "--"]
CMD ["node", "dist/main.js"]
