#!/bin/sh
set -eu
case "${1:-}" in
  carga|integracion) name="feria_test_$1" ;;
  *) echo "Seleccioná integracion o carga." >&2; exit 1 ;;
esac
password=$(cat /run/secrets/postgres_password)
export FERIA_TEST_DATABASE_URL="postgresql://postgres:$password@db-test:5432/$name"
if [ "$1" = integracion ]; then
  exec node scripts/probar-postgres.mjs
fi
shift
exec node scripts/carga-feria.mjs --postgres "$@"
