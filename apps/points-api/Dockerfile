# Built from the repository root so the workspace's @gleam/core resolves:
#   docker build -f apps/points-api/Dockerfile .
FROM node:22-slim@sha256:c88745c2d38bc82ba20d2bdfdb18423b1d2b8968dbcfc6dbae140044ed14b31e
WORKDIR /app
RUN corepack enable
COPY . .
# --ignore-scripts skips the root `prepare` (lefthook needs a git checkout).
RUN pnpm install --frozen-lockfile --ignore-scripts --filter "@gleam/points-api..."
ENV NODE_ENV=production
CMD ["pnpm", "--filter", "@gleam/points-api", "start"]
