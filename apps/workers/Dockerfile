# Built from the repo root: docker build -f apps/api/Dockerfile .
FROM node:22-alpine AS base
RUN corepack enable
WORKDIR /repo

FROM base AS build
COPY . .
RUN pnpm install --frozen-lockfile
RUN pnpm turbo run build --filter=@hl/workers... --filter=@hl/db
RUN pnpm deploy --filter=@hl/workers --prod --legacy /out

FROM node:22-alpine
# PDF ingestion: pdftotext/pdftoppm/pdfinfo and Tesseract with the Arabic-script languages;
# speech: ffmpeg (MP3 encoding) and eSpeak NG (the dev voice); pg_dump for nightly backups.
RUN apk add --no-cache poppler-utils tesseract-ocr tesseract-ocr-data-ara tesseract-ocr-data-urd tesseract-ocr-data-fas \
    ffmpeg espeak-ng postgresql16-client
WORKDIR /app
ENV NODE_ENV=production
COPY --from=build /out .
EXPOSE 4100
HEALTHCHECK --interval=30s --timeout=5s CMD wget -qO- http://127.0.0.1:4100/health || exit 1
CMD ["node", "dist/index.js"]
