#!/bin/sh
. "$(dirname "$0")/common.sh"
connect
# Nombre único de una base desechable sin acceso a la API.
tmp=$(mktemp -d)
trap 'rmdir "$tmp"' EXIT
target="tc_restore_test_$(date +%s)_$(basename "$tmp" | tr -cd '[:alnum:]' | tr A-Z a-z)"
[ "$target" != "$PGDATABASE" ] || fail 'Destino de prueba ocupado.'
source=${1:-latest}
sh "$OPS/restore.sh" "$source" "$target"
# Se elimina únicamente la base efímera que se acaba de crear y validar.
dropdb -w --maintenance-db=postgres "$target"
echo 'Prueba de recuperación completada.'
