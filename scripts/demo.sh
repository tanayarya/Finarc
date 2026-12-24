#!/bin/sh
# Demo data in its own local database (finarc_sample_demo). Your real data is never opened.
#
#   scripts/demo.sh seed   create the database and fill it (once)
#   scripts/demo.sh dev    run the app on the demo data at http://localhost:3000
set -e
cd "$(dirname "$0")/.."
set -a; [ -f .env ] && . ./.env; set +a
case "$DATABASE_URL" in
  *@localhost*|*@127.0.0.1*) ;;
  *) echo "The demo only runs against a local database." >&2; exit 1 ;;
esac
DATABASE_URL=$(printf %s "$DATABASE_URL" | sed -E 's#/[A-Za-z0-9_]+(\?|$)#/finarc_sample_demo\1#')
export DATABASE_URL
case "$1" in
  seed) npx prisma db push --skip-generate && npx tsx --tsconfig tsconfig.json tests/demo/seed.ts ;;
  dev) exec npx next dev -p "${PORT:-3000}" ;;
  *) echo "Usage: scripts/demo.sh seed|dev" >&2; exit 1 ;;
esac
