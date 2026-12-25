#!/usr/bin/env bash
# Daily PostgreSQL backup -> gzip -> optional AES-256-CBC encryption -> Cloudflare R2 (`backups/db/`)
# Required env vars (load from /etc/dmosengineering/backup.env — chmod 600, root/backup user only):
#   DATABASE_URL, R2_ACCOUNT_ID, R2_BUCKET_NAME, AWS_ACCESS_KEY_ID, AWS_SECRET_ACCESS_KEY
# Optional:
#   BACKUP_PASSPHRASE_FILE=/etc/dmosengineering/backup.passphrase (recommended for encryption at rest)

set -euo pipefail
umask 077

: "${DATABASE_URL:?DATABASE_URL is required}"
: "${R2_ACCOUNT_ID:?R2_ACCOUNT_ID is required}"
: "${R2_BUCKET_NAME:?R2_BUCKET_NAME is required}"
: "${AWS_ACCESS_KEY_ID:?AWS_ACCESS_KEY_ID is required}"
: "${AWS_SECRET_ACCESS_KEY:?AWS_SECRET_ACCESS_KEY is required}"

TIMESTAMP="$(date -u +%Y%m%dT%H%M%SZ)"
WORKDIR="$(mktemp -d)"
DUMP_FILE="${WORKDIR}/dmosengineering-${TIMESTAMP}.sql.gz"
UPLOAD_FILE="${DUMP_FILE}"
OBJECT_KEY="backups/db/dmosengineering-${TIMESTAMP}.sql.gz"

cleanup() {
  rm -rf "${WORKDIR}"
}
trap cleanup EXIT

pg_dump --no-owner --no-privileges "${DATABASE_URL}" | gzip -9 > "${DUMP_FILE}"

if [[ -n "${BACKUP_PASSPHRASE_FILE:-}" && -f "${BACKUP_PASSPHRASE_FILE}" ]]; then
  ENC_FILE="${DUMP_FILE}.enc"
  openssl enc -aes-256-cbc -salt -pbkdf2 \
    -in "${DUMP_FILE}" \
    -out "${ENC_FILE}" \
    -pass "file:${BACKUP_PASSPHRASE_FILE}"
  rm -f "${DUMP_FILE}"
  UPLOAD_FILE="${ENC_FILE}"
  OBJECT_KEY="${OBJECT_KEY}.enc"
fi

R2_ENDPOINT="https://${R2_ACCOUNT_ID}.r2.cloudflarestorage.com"

aws s3 cp "${UPLOAD_FILE}" "s3://${R2_BUCKET_NAME}/${OBJECT_KEY}" \
  --endpoint-url "${R2_ENDPOINT}" \
  --region auto \
  --only-show-errors

echo "[backup] Uploaded ${OBJECT_KEY} successfully."
