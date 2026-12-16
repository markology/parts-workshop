#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"

echo "==> Parts Studio local setup"

if ! command -v docker >/dev/null 2>&1; then
  echo "Docker is required. Install Docker Desktop, then re-run: pnpm setup:local"
  exit 1
fi

if ! docker info >/dev/null 2>&1; then
  echo "Docker is installed but not running. Start Docker Desktop, then re-run: pnpm setup:local"
  exit 1
fi

if ! command -v pnpm >/dev/null 2>&1; then
  echo "pnpm is required. Install: https://pnpm.io/installation"
  exit 1
fi

if [ ! -f .env ]; then
  echo "==> Creating .env from .env.example"
  cp .env.example .env
else
  echo "==> .env already exists (leaving it alone)"
fi

echo "==> Starting local Postgres (docker compose)"
docker compose up -d

echo "==> Waiting for Postgres to be healthy"
for i in $(seq 1 60); do
  if docker compose exec -T db pg_isready -U parts -d parts_studio >/dev/null 2>&1; then
    break
  fi
  if [ "$i" -eq 60 ]; then
    echo "Postgres did not become ready in time. Check: docker compose logs db"
    exit 1
  fi
  sleep 1
done

echo "==> Installing dependencies"
pnpm install

echo "==> Applying migrations + syncing schema"
pnpm db:migrate

echo "==> Seeding local demo data"
pnpm db:seed

echo ""
echo "Setup complete."
echo "  Start the app:  pnpm dev"
echo "  Open:           http://localhost:3000/login"
echo "  Login:          local@parts.studio / localdev123"
echo "  Reset DB:       pnpm db:reset"
