#!/bin/sh
. "$(dirname "$0")/common.sh"
connect
stamp=$(date -u +%Y%m%dT%H%M%SZ)
stage=$(mktemp -d "$DIR/.partial-$stamp-XXXXXX")
name="feria-${stage##*/.partial-}"

cleanup() {
  rm -f "$stage/base.tmp" "$stage/base.dump" "$stage/control.tsv" "$stage/SHA256SUMS"
  rmdir "$stage" 2>/dev/null || :
}
trap cleanup EXIT
trap 'exit 1' INT TERM

(
  cd "$stage"
  psql -XqAtw -F "$(printf '\t')" -v ON_ERROR_STOP=1 -f "$OPS/snapshot.sql"
  # Si el subproceso de pg_dump falló, psql puede terminar con 0. Nunca publicar el temporal.
  [ -s base.dump ] && [ -s control.tsv ] || fail 'Copia incompleta de PostgreSQL.'
  pg_restore --list base.dump >/dev/null
  sha256sum base.dump control.tsv > SHA256SUMS
)
[ ! -e "$DIR/$name" ] || fail 'El nombre de esta copia ya existe.'
mv "$stage" "$DIR/$name"
trap - EXIT INT TERM

# La rotación solo sucede después de publicar una copia completa.
cutoff=$(( $(date +%s) - DAYS * 86400 ))
for old in "$DIR"/feria-????????T??????Z-??????; do
  [ -d "$old" ] && [ ! -L "$old" ] && [ -f "$old/SHA256SUMS" ] || continue
  [ "$old" != "$DIR/$name" ] || continue
  modified=$(stat -c %Y "$old/SHA256SUMS")
  if [ "$modified" -lt "$cutoff" ]; then
    rm -f "$old/base.dump" "$old/control.tsv" "$old/SHA256SUMS"
    rmdir "$old" || echo "Revisar archivos adicionales en $old." >&2
  fi
done
printf '%s\n' "$name"
