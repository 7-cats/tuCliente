#!/bin/sh
. "$(dirname "$0")/common.sh"
[ "$#" -eq 2 ] || fail 'Uso de restore.sh <latest o nombre de copia> <tc_restore_nombre_nuevo>'
source=$1
target=$2
case "$target" in
  *[!a-z0-9_]*|tc_restore_) fail 'Nombre de destino inválido.' ;;
  tc_restore_*) ;;
  *) fail 'Se requiere una base nueva con prefijo tc_restore_.' ;;
esac
[ "${#target}" -le 59 ] && [ "$target" != "$PGDATABASE" ] || fail 'Destino reservado o demasiado largo.'

case "$source" in
  latest) dir=$(latest) || fail 'No hay copias para restaurar.' ;;
  *[!a-zA-Z0-9_-]*) fail 'Nombre de copia inválido.' ;;
  feria-????????T??????Z-??????) dir="$DIR/$source" ;;
  *) fail 'Indicá latest o el nombre completo de la copia.' ;;
esac
[ -d "$dir" ] && [ ! -L "$dir" ] || fail 'No se encontró esa copia.'
cd "$dir"
for file in base.dump control.tsv SHA256SUMS; do
  [ -s "$file" ] && [ ! -L "$file" ] || fail 'La copia está incompleta.'
done
sha256sum base.dump control.tsv | cmp -s SHA256SUMS - || fail 'Falló la verificación de integridad de la copia.'
pg_restore --list base.dump >/dev/null
connect

# CREATE DATABASE falla si el destino ya existe. Nunca usar --clean ni --create con pg_restore.
createdb -w --maintenance-db=postgres --template=template0 --owner=tucliente_api "$target"
echo "Verificando ${dir##*/} en la base nueva $target."
pg_restore -w --single-transaction --exit-on-error --no-owner --no-acl --role=tucliente_api --dbname="$target" base.dump
report=$(mktemp)
trap 'rm -f "$report"' EXIT
psql -XqAtw -F "$(printf '\t')" -v ON_ERROR_STOP=1 -d "$target" -f "$OPS/control.sql" >"$report"
cmp -s control.tsv "$report" || fail "La copia restaurada en $target difiere de los datos de control. No activar."
echo "Restauración verificada en $target. El servicio sigue conectado a su base original."
