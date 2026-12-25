# Built from the repo root: docker build -f apps/web/Dockerfile .
# Production web hosting is Cloudflare Workers via OpenNext (docs/deployment.md);
# this image is for local full-stack runs and VPS fallback.
FROM node:22-alpine AS build
RUN corepack enable
WORKDIR /repo
COPY . .
RUN pnpm install --frozen-lockfile
RUN pnpm turbo run build --filter=@hl/web...

FROM node:22-alpine
WORKDIR /app
ENV NODE_ENV=production PORT=3000 HOSTNAME=0.0.0.0
COPY --from=build /repo/apps/web/.next/standalone ./
COPY --from=build /repo/apps/web/.next/static ./apps/web/.next/static
# Static files: the service worker (built into public/ by Serwist), icons and favicon. The
# standalone server does not include public/, so it must be copied (otherwise /sw.js 404s).
COPY --from=build /repo/apps/web/public ./apps/web/public
EXPOSE 3000
CMD ["node", "apps/web/server.js"]
