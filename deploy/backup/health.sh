#!/bin/sh
. "$(dirname "$0")/common.sh"
[ ! -e "$DIR/.fallo" ] || fail 'Falló la última copia automática.'
fresh 93600 || fail 'No hay una copia completa de menos de 26 horas.'
