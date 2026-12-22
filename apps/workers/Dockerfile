# Built from the repo root: docker build -f apps/workers/Dockerfile .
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
# speech: ffmpeg (MP3 encoding) and eSpeak NG (the dev voice).
# Nightly backups need pg_dump/pg_restore of the server's major version (16): a newer pg_dump
# writes dumps that PostgreSQL 16 cannot restore cleanly, and Alpine 3.25 no longer packages
# PostgreSQL 16. The client is taken from the official postgres:16-alpine image instead, with
# the shared libraries it links; the version check below fails the build if any is missing.
COPY --from=postgres:16-alpine /usr/local/bin/pg_dump /usr/local/bin/pg_restore /usr/local/bin/
COPY --from=postgres:16-alpine /usr/local/lib/libpq.so.5* /usr/local/lib/
RUN apk add --no-cache poppler-utils tesseract-ocr tesseract-ocr-data-ara \
    ffmpeg espeak-ng openssl lz4-libs zstd-libs zlib libldap krb5-libs \
 && pg_dump --version | grep -q ' 16\.' && pg_restore --version | grep -q ' 16\.'
# Alpine packages no Urdu or Persian Tesseract data: fetch the upstream tessdata_fast models
# (the files Debian and Ubuntu package) at a pinned tag and check them.
ARG TESSDATA=https://raw.githubusercontent.com/tesseract-ocr/tessdata_fast/4.1.0
RUN wget -qO /usr/share/tessdata/urd.traineddata "$TESSDATA/urd.traineddata" \
 && wget -qO /usr/share/tessdata/fas.traineddata "$TESSDATA/fas.traineddata" \
 && printf '%s  %s\n' \
    62e8250ce2a994106e313a82e26a516a39e2cf159d0ce3c5b5008387fd0d555f /usr/share/tessdata/urd.traineddata \
    db1c0a91208aff00d3cf1ed2c1d23f76419afd5f024688b4f71adc3f2ce4a505 /usr/share/tessdata/fas.traineddata \
    | sha256sum -c - \
 && tesseract --list-langs | grep -qx urd && tesseract --list-langs | grep -qx fas
WORKDIR /app
ENV NODE_ENV=production
COPY --from=build /out .
EXPOSE 4100
HEALTHCHECK --interval=30s --timeout=5s CMD wget -qO- http://127.0.0.1:4100/health || exit 1
CMD ["node", "dist/index.js"]
