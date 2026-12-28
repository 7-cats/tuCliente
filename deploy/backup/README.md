# Copias del piloto de feria

El servicio `backup` corre con PostgreSQL 17. Al arrancar crea una copia si falta o tiene al menos 24 horas. Revisa la antigüedad cada cinco minutos. Ante un error, queda marcado como no saludable y reintenta al minuto. El control de salud también falla si la última copia está incompleta o tiene 26 horas o más. Una copia manual exitosa reinicia el intervalo de 24 horas.

El volumen privado `/backups` contiene un directorio por copia con fecha UTC, `base.dump`, `control.tsv` y `SHA256SUMS`. PostgreSQL entrega la misma instantánea a `pg_dump` y al informe de control, aunque se sigan registrando operaciones. Las copias se publican solo al terminar y la rotación se ejecuta después del éxito. El período predeterminado es de 14 días y se configura mediante `BACKUP_RETENTION_DAYS`.

## Operación

Usá el mismo archivo de entorno, proyecto y configuración de Compose del despliegue. En los ejemplos, `dc` representa esa invocación. El secreto para conectarse se lee dentro del contenedor.

```sh
dc exec -T backup sh /ops/backup.sh
dc exec -T backup sh /ops/health.sh
dc exec -T backup sh /ops/test-restore.sh latest
```

El primer comando imprime el nombre completo de la copia. Guardalo para identificar la versión exacta. Se puede reemplazar `latest` por ese nombre. Para probar una copia antes de cambiar de versión, indicá el nombre que imprimió el primer comando. La prueba crea una base temporal con nombre único y la elimina únicamente tras verificar sus datos. Si falla, revisá los registros. Un destino nuevo que haya quedado incompleto requiere revisión manual.

## Recuperación de una copia

1. Identificá una copia confiable y el código que corresponde a su esquema. Para recuperar desde otro equipo, copiá el directorio completo a `/backups` del servicio de recuperación. Asegurate de que existan los roles originales. Si la base habitual no responde pero el servicio de PostgreSQL sí, podés ejecutar `dc run --rm --no-deps --entrypoint sh backup /ops/restore.sh NOMBRE tc_restore_ensayo`.
2. Para una recuperación planificada, frená las escrituras antes de tomar la última copia. Con `backup` en marcha, ejecutá `dc exec -T backup sh /ops/restore.sh NOMBRE tc_restore_ensayo`. Reemplazá `NOMBRE` por el directorio elegido y usá un destino **nuevo** con prefijo `tc_restore_`. La restauración no modifica la base activa. Comprueba la integridad de los archivos, importa en una sola transacción y compara cuentas, turnos, compras, canjes y saldos. Si falla, no actives el destino.
3. Anotá el `PGDATABASE` anterior, los movimientos posteriores a la copia que deban conciliarse y la hora de corte. Antes de abrir al público, configurá `PGDATABASE` con el nombre restaurado en el entorno del despliegue y recreá los servicios `api` y `backup`. Revisá que el proxy pueda resolver la API recreada. Verificá estado, sesiones, movimientos y totales de cierre. Creá una nueva copia y repetí la prueba.
4. Si necesitás volver atrás, mantené las escrituras detenidas, recuperá el valor previo de `PGDATABASE` y recreá los mismos servicios. Si se aceptaron operaciones después del cambio, conciliá esas operaciones antes de reabrir.

## Límites y custodia

- La copia incluye datos y sesiones. Tratá el volumen como información privada. Los archivos tienen permisos restringidos y **no están cifrados por estos scripts**. Guardá una réplica cifrada fuera del servidor y probá su restauración. Los controles de integridad detectan daños, pero no acreditan el origen del archivo.
- Conservá aparte los secretos, las tarjetas de acceso, la configuración y la revisión de código. El volcado cubre la base de feria y excluye los roles del clúster y los archivos del host.
- La frecuencia diaria permite perder hasta aproximadamente un día de cambios ante una falla. Hacé copias manuales antes y después de cada jornada. No elimines los volúmenes al actualizar.
- Requisitos del servicio de copia: acceso de escritura a `/backups` y `/tmp`, acceso de lectura a los scripts y al secreto, y un rol con `CREATEDB` que herede y pueda asumir el rol `tucliente_api`. Si las copias son grandes, reservá espacio adicional para la base temporal y los informes de prueba.
