#!/bin/sh
set -e

echo "[dev-entrypoint] APP_ENV=${APP_ENV:-development}"

echo "[dev-entrypoint] Ensuring database schema is up to date..."
npx prisma db push --skip-generate

if [ "${ENABLE_SEEDER}" = "true" ]; then
  echo "[dev-entrypoint] Running seeder (skips automatically if data already exists)..."
  npx tsx prisma/seed.ts || echo "[dev-entrypoint] Seeder encountered an error (continuing)"
fi

echo "[dev-entrypoint] Starting backend with hot reload on port ${APP_PORT:-4000}"
exec npx tsx watch src/server.ts
