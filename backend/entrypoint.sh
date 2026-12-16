#!/bin/sh
set -e

echo "Waiting for PostGIS at ${POSTGRES_HOST:-db}:${POSTGRES_PORT:-5432}…"
until pg_isready -h "${POSTGRES_HOST:-db}" -p "${POSTGRES_PORT:-5432}" -U "${POSTGRES_USER:-relisa}" >/dev/null 2>&1; do
  sleep 1
done

python manage.py migrate --noinput
python manage.py collectstatic --noinput >/dev/null

if [ "${SEED_DEMO:-0}" = "1" ] && [ "$(python manage.py shell -c 'from apps.geo.models import Province; print(Province.objects.count())')" = "0" ]; then
  echo "Seeding demo data…"
  python manage.py seed_demo
fi

exec "$@"
