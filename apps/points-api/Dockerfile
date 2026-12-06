# Built from the repository root so the workspace's @gleam/core resolves:
#   docker build -f apps/points-api/Dockerfile .
FROM node:22-slim@sha256:be979e5523c76fa4d5ca4ebd3099078f220aa47ec39c48ad5b5df9314debd6eb
WORKDIR /app
RUN corepack enable
COPY . .
# --ignore-scripts skips the root `prepare` (lefthook needs a git checkout).
RUN pnpm install --frozen-lockfile --ignore-scripts --filter "@gleam/points-api..."
ENV NODE_ENV=production
CMD ["pnpm", "--filter", "@gleam/points-api", "start"]
