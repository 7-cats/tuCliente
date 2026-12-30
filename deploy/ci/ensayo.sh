#!/usr/bin/env bash
# Solo ensayo en un proyecto y volúmenes nuevos, con CA propia y sin DNS público.
set -euo pipefail
cd "$(dirname "$0")/../.."
tmp=$(mktemp -d "$PWD/.feria-ci-XXXXXXXX")
project="tc-check-$(date +%s)-$$"
config="$tmp/config"
export FERIA_RELEASE=dev
export FERIA_GOOGLE_CLIENT_ID=''
export FERIA_DOMAIN=feria.test PGDATABASE=tucliente
if command -v cygpath >/dev/null; then
  export FERIA_SECRETS_DIR=$(cygpath -m "$config")
  export MSYS2_ARG_CONV_EXCL="/ops/;/data/"
else
  export FERIA_SECRETS_DIR="$config"
fi
export FERIA_PORT=${FERIA_CHECK_WEB_PORT:-24188}
export FERIA_TEST_PORT=${FERIA_TEST_PORT:-24443}
node deploy/preparar.mjs feria.test "$config" "$FERIA_PORT"
dc(){ docker compose -p "$project" --env-file "$config/feria.env" -f compose.yaml -f compose.ensayo.yaml "$@"; }
cleanup(){
  local rc=$?
  if ((rc)); then dc ps || true; fi
  dc --profile pruebas down -v --remove-orphans || true
  if [[ "$tmp" == "$PWD"/.feria-ci-???????? && "$config" == "$tmp/config" && ! -L "$config" ]]; then
    rm -f -- "$config"/{api_password,db_password,postgres_password,staff_hashes,Accesos.html,Superadmin.html,feria.env,test.crt}
    rmdir "$config" "$tmp"
  fi
}
trap cleanup EXIT
dc config --quiet
dc build api web backup pruebas
dc up -d --no-build --wait --wait-timeout 180
for n in {1..25}; do
  if dc exec -T tls-test cat /data/caddy/pki/authorities/local/root.crt >"$config/test.crt" 2>/dev/null; then break; fi
  sleep 1
done
node deploy/ci/https.mjs "$config"
if [[ "${FERIA_PROBAR_CHROME:-0}" == 1 ]]; then
  "${PYTHON:-python3}" deploy/ci/pantalla.py
fi
dc exec -T backup sh /ops/backup.sh
dc exec -T backup sh /ops/health.sh
dc exec -T backup sh /ops/test-restore.sh latest
dc restart api
dc up -d --wait --no-build --wait-timeout 120
dc exec -T db psql -U postgres -d tucliente -Atc "SELECT count(*) FROM piloto.feria_turnos WHERE estado='ok'" | grep -qx 2
dc exec -T db psql -U postgres -d tucliente -Atc "SELECT sum(abonado) FROM piloto.feria_cuotas" | grep -qx 1000000
dc run --rm pruebas integracion
dc exec -T db-test createdb -U postgres feria_test_carga
dc run --rm pruebas carga --visitantes "${CARGA_VISITANTES:-45}" --pausa-ms "${CARGA_PAUSA_MS:-1000}" --segundos "${CARGA_SEGUNDOS:-20}" --p95-ms "${CARGA_P95_MS:-4000}"
echo "Ensayo de entrega finalizado."
