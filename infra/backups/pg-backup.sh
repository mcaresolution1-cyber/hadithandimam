#!/bin/sh
# Nightly pg_dump to R2 (S3-compatible). Run from cron on the VPS:
#   15 2 * * * /opt/hl/infra/backups/pg-backup.sh >> /var/log/hl-backup.log 2>&1
# Needs: pg_dump, aws CLI v2, and the env vars below (see .env.example).
set -eu
STAMP=$(date -u +%Y-%m-%dT%H%M%SZ)
FILE="/tmp/hl-${STAMP}.dump"
pg_dump --format=custom --no-owner --dbname="${DATABASE_URL}" --file="${FILE}"
AWS_ACCESS_KEY_ID="${S3_ACCESS_KEY_ID}" AWS_SECRET_ACCESS_KEY="${S3_SECRET_ACCESS_KEY}" \
  aws s3 cp "${FILE}" "s3://${S3_BUCKET}/backups/postgres/hl-${STAMP}.dump" \
  --endpoint-url "${S3_ENDPOINT}" --region "${S3_REGION:-auto}"
rm -f "${FILE}"
echo "backup ok: hl-${STAMP}.dump"
