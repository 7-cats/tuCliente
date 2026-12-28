#!/usr/bin/env bash
# Interfaz de operación en el host Linux. No ejecuta el archivo .env como shell.
set -euo pipefail
root="${FERIA_ROOT:-}"
[[ "$root" == /* && "$root" != / && "$root" != */ && -r "$root/config/feria.env" ]] || {
  echo 'Definí FERIA_ROOT con la ruta absoluta del entorno ya preparado.' >&2; exit 1;
}
envfile="$root/config/feria.env"
var(){ sed -n "s/^$1=//p" "$envfile"; }
domain=$(var FERIA_DOMAIN)
port=$(var FERIA_PORT)
[[ "$domain" =~ ^[a-z0-9.-]+\.[a-z]+$ && "$port" =~ ^[0-9]+$ && "$(var FERIA_SECRETS_DIR)" == "$root/config" ]] ||
  { echo 'Dominio, puerto o ruta de secretos inválidos.' >&2; exit 1; }
unset FERIA_PROXY_NETWORK FERIA_DOMAIN FERIA_PORT FERIA_SECRETS_DIR PGDATABASE BACKUP_RETENTION_DAYS COMPOSE_FILE COMPOSE_PROFILES
tls=$(var FERIA_TLS)
case "$tls" in
  proxy|red|caddy) ;;
  *) echo 'Elegí FERIA_TLS=proxy, red o caddy.' >&2; exit 1;;
esac
active(){
  local sha
  sha=$(cat "$root/actual")
  [[ "$sha" =~ ^[a-f0-9]{40}$ ]] || exit 1
  printf '%s' "$sha"
}
dc(){
  local sha=$1
  shift
  local dir="$root/releases/$sha"
  local -a files=(-f "$dir/compose.yaml")
  if [[ "$tls" == caddy ]]; then files+=(-f "$dir/compose.tls.yaml"); fi
  if [[ "$tls" == red ]]; then files+=(-f "$dir/compose.proxy.yaml"); fi
  FERIA_RELEASE="$sha" docker compose -p tucliente-feria --env-file "$envfile" "${files[@]}" "$@"
}
check(){
  local sha=$1 id service
  for service in db api web backup; do
    id=$(dc "$sha" ps -q "$service")
    [[ -n "$id" && "$(docker inspect --format '{{.State.Health.Status}}' "$id")" == healthy ]] ||
      { echo "Revisar servicio $service" >&2; return 1; }
  done
  curl -fsS --max-time 8 "http://127.0.0.1:$port/health/ready" -H "Host: $domain" | grep -q '"ok":true' || return 1
  curl -fsS --retry 5 --retry-all-errors --max-time 8 --retry-max-time 65 "https://$domain/health/ready" | grep -q '"ok":true' || return 1
  curl -fsS --max-time 12 "https://$domain/" | grep '/feria.js' >/dev/null || return 1
  curl -fsS --max-time 15 "https://$domain/feria.js" -o /dev/null || return 1
  echo "Feria disponible con HTTPS y cuatro servicios saludables ($sha)."
}
case "${1:-}" in
  comprobar) [[ ! -f "$root/pendiente" ]] || { echo 'Quedó una publicación sin confirmar.' >&2; exit 1; }; check "$(active)";;
  dc) shift; dc "$(active)" "$@";;
  validar)
    cd "$(dirname "$0")/.."
    files=(-f compose.yaml)
    if [[ "$tls" == caddy ]]; then files+=(-f compose.tls.yaml); fi
    if [[ "$tls" == red ]]; then files+=(-f compose.proxy.yaml); fi
    docker compose -p tucliente-feria --env-file "$envfile" "${files[@]}" config --quiet
    echo "Configuración válida para $domain con modo $tls."
    ;;
  diagnostico)
    sha=$(cat "$root/pendiente")
    [[ "$sha" =~ ^[a-f0-9]{40}$ ]] || exit 1
    dc "$sha" ps
    dc "$sha" logs --tail 25 api backup web
    ;;
  publicar|volver)
    exec 9>"$root/publicar.lock"
    flock -n 9 || { echo 'Ya hay una publicación en curso.' >&2; exit 1; }
    umask 077
    mkdir -p "$root/releases"
    if [[ "$1" == publicar ]]; then
      cd "$(dirname "$0")/.."
      sha=$(git rev-parse HEAD)
      [[ "$sha" == "${GITHUB_SHA:-$sha}" && "$sha" =~ ^[a-f0-9]{40}$ ]] || { echo 'Revisión distinta de la aprobada.' >&2; exit 1; }
      dir="$root/releases/$sha"
      if [[ ! -d "$dir" ]]; then
        tmp=$(mktemp -d "$root/releases/.preparando-XXXXXX")
        git archive "$sha" | (umask 022; tar -x -C "$tmp")
        mv "$tmp" "$dir"
      fi
      dc "$sha" config --quiet
      dc "$sha" build api web backup
    else
      sha="${2:-}"
      [[ "$sha" =~ ^[a-f0-9]{40}$ && -d "$root/releases/$sha" ]] || { echo 'Indicá una revisión local completa.' >&2; exit 1; }
      dc "$sha" config --quiet
    fi
    if [[ -f "$root/actual" ]]; then
      old=$(active)
      if [[ "$1" == publicar ]]; then
        dc "$old" exec -T backup sh /ops/backup.sh
        dc "$old" exec -T backup sh /ops/test-restore.sh latest
      fi
      printf '%s\n' "$old" >"$root/anterior"
    fi
    printf '%s\n' "$sha" >"$root/pendiente"
    dc "$sha" up -d --no-build --wait --wait-timeout 180
    check "$sha"
    mv "$root/pendiente" "$root/actual"
    ;;
  *) echo 'Uso: operar.sh publicar | comprobar | dc ps | volver SHA_COMPLETO' >&2; exit 2;;
esac
