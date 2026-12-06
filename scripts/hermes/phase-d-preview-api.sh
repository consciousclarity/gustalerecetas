#!/usr/bin/env bash
# THE PHASE D PREVIEW API.
#
# Runs the API against the LOCAL scratch fixture database, on port
# 8744, with the same non-secret values CI uses. Nothing here talks to
# a real MinIO or a real auth provider, and NOTHING HERE TOUCHES LIVE.
#
# The MEDIA is served separately: the preview's images live in
# apps/web/public/preview/ and astro dev proxies /media to the media
# server on 8745.
set -euo pipefail

cd "$(dirname "$0")/../.."
source scripts/lib/test_pg.sh

DB="${1:-gustale_preview_phasec}"
PORT="${2:-8744}"

export DATABASE_URL="postgres://${TEST_PG_USER}:${TEST_PG_PASSWORD}@127.0.0.1:${TEST_PG_PORT}/${DB}"
export PORT="$PORT"
export HOST="127.0.0.1"
export NODE_ENV="development"
export CORS_ORIGIN="http://127.0.0.1:4321"
export SESSION_SECRET="preview-session-secret-not-real-0123456789abcdef"
export AUTH_SECRET="preview-auth-secret-not-real-0123456789abcdef"
export BETTER_AUTH_SECRET="preview-better-auth-secret-not-real-0123456789abcdef"
export MINIO_ENDPOINT="http://127.0.0.1:9000"
export MINIO_ACCESS_KEY="preview-access-key"
export MINIO_SECRET_KEY="preview-secret-key"
export MINIO_BUCKET_PUBLIC="gustale-public"
export MINIO_BUCKET_PRIVATE="gustale-media"
export MINIMAX_LIVE_GENERATION="false"

cd apps/api
exec ./node_modules/.bin/tsx watch src/server.ts
