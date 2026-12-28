#!/bin/sh
set -eu
umask 077
export LC_ALL=C
export PGCONNECT_TIMEOUT=10
export PGAPPNAME=tucliente-backup
export PGHOST=${PGHOST:-db}
export PGUSER=${PGUSER:-tucliente}
export PGDATABASE=${PGDATABASE:-tucliente}
DAYS=${BACKUP_RETENTION_DAYS:-14}
OPS=$(CDPATH='' cd "$(dirname "$0")" && pwd)
DIR=/backups

fail() {
  echo "$*" >&2
  exit 1
}

case "$DAYS" in
  ''|*[!0-9]*|0*|?????*) fail 'BACKUP_RETENTION_DAYS debe estar entre 1 y 9999.' ;;
esac

connect() {
  # Leer el secreto solo en el proceso que opera con PostgreSQL.
  PGPASSWORD=$(cat "${POSTGRES_PASSWORD_FILE:-/run/secrets/db_password}") || fail 'No se pudo leer la contraseña de PostgreSQL.'
  [ -n "$PGPASSWORD" ] || fail 'La contraseña de PostgreSQL está vacía.'
  export PGPASSWORD
}

# Solo se publican directorios completos. La fecha UTC permite ordenarlos por nombre.
latest() {
  selected=''
  for candidate in "$DIR"/feria-????????T??????Z-??????; do
    [ -d "$candidate" ] && [ ! -L "$candidate" ] || continue
    selected=$candidate
  done
  [ -n "$selected" ] || return 1
  printf '%s\n' "$selected"
}

fresh() {
  path=$(latest) || return 1
  [ -s "$path/base.dump" ] && [ -s "$path/control.tsv" ] && [ -s "$path/SHA256SUMS" ] || return 1
  when=$(stat -c %Y "$path/SHA256SUMS") || return 1
  age=$(( $(date +%s) - when ))
  [ "$age" -ge 0 ] && [ "$age" -lt "$1" ]
}
