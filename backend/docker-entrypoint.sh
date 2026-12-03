#!/bin/sh
set -e

echo "[entrypoint] APP_ENV=${APP_ENV:-production}"

echo "[entrypoint] Applying database migrations..."
if ! npx prisma migrate deploy; then
  echo "[entrypoint] migrate deploy failed, falling back to db push"
  npx prisma db push --skip-generate
fi

if [ "${ENABLE_SEEDER}" = "true" ]; then
  echo "[entrypoint] Running seeder (skips automatically if data already exists)..."
  npx tsx prisma/seed.ts || echo "[entrypoint] Seeder encountered an error (continuing)"
fi

if [ -n "${BOOTSTRAP_MANAGER_EMAIL:-}" ] && [ -n "${BOOTSTRAP_MANAGER_PASSWORD:-}" ]; then
  echo "[entrypoint] Ensuring initial MANAGER account..."
  node dist/bootstrap.js
fi

echo "[entrypoint] Starting API server on port ${APP_PORT:-4000}"
exec node dist/server.js
