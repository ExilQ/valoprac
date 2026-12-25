# Build context: the repository root. The service itself has no packages; the first stage only bundles the game's rules.
FROM node:24-slim AS bundle
WORKDIR /repo
RUN corepack enable && corepack prepare pnpm@11.25.0 --activate
COPY . .
RUN pnpm install --frozen-lockfile && pnpm build:ranking

FROM node:24-slim
WORKDIR /app
ENV NODE_ENV=production
COPY --from=bundle /repo/server/ranking/package.json /repo/server/ranking/*.js ./
COPY --from=bundle /repo/server/ranking/dist/verifier.js ./dist/verifier.js
CMD ["node","server.js"]
