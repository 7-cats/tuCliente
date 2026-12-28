#!/bin/sh
. "$(dirname "$0")/common.sh"
trap 'exit 0' INT TERM
while :; do
  delay=300
  if [ -e "$DIR/.fallo" ] || ! fresh 86400; then
    if sh "$OPS/backup.sh"; then
      rm -f "$DIR/.fallo"
    else
      echo 'Falló la copia automática. Se reintentará en un minuto.' >&2
      touch "$DIR/.fallo"
      delay=60
    fi
  fi
  sleep "$delay" &
  wait "$!"
done
