# One-shot migration runner: docker build -f packages/db/Dockerfile .
FROM node:22-alpine
RUN corepack enable
WORKDIR /repo
COPY . .
RUN pnpm install --frozen-lockfile && pnpm turbo run build --filter=@hl/db
WORKDIR /repo/packages/db
CMD ["pnpm", "migrate"]
