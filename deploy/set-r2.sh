#!/usr/bin/env bash
# Записати доступ до Cloudflare R2 для резервних копій PyGarden у /etc/pygarden/r2.env
set -euo pipefail
umask 077
read -rp "S3 endpoint (https://...eu.r2.cloudflarestorage.com): " endpoint
read -rp "Access Key ID: " key_id
read -rsp "Secret Access Key (не відображається): " secret
echo
cat > /etc/pygarden/r2.env <<ENV
RCLONE_CONFIG_R2_TYPE=s3
RCLONE_CONFIG_R2_PROVIDER=Cloudflare
RCLONE_CONFIG_R2_ENDPOINT=${endpoint%/}
RCLONE_CONFIG_R2_ACCESS_KEY_ID=$key_id
RCLONE_CONFIG_R2_SECRET_ACCESS_KEY=$secret
RCLONE_CONFIG_R2_NO_CHECK_BUCKET=true
R2_BUCKET=pygarden-backups
ENV
echo "Збережено в /etc/pygarden/r2.env"
