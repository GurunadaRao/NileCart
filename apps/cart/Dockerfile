FROM node:22-alpine AS base
RUN corepack enable
WORKDIR /app

FROM base AS builder
COPY package.json tsconfig.json ./
COPY ../../package.json ../../pnpm-lock.yaml ../../pnpm-workspace.yaml ../../tsconfig.json ../../turbo.json ../../
RUN pnpm install --frozen-lockfile=false
COPY . .
RUN pnpm --filter @nilecaer/cart build

FROM base AS runner
ENV NODE_ENV=production
COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/dist ./dist
COPY --from=builder /app/package.json ./package.json
EXPOSE 3003
CMD ["node", "dist/server.js"]
