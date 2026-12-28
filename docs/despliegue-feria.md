# tuCliente · Entrega de la feria

**Demo en Internet con 15 puestos, invitados sin registro y sellos de prueba.** El despliegue real queda a cargo del operador. Usar datos ficticios. La aplicación no cobra ni transfiere dinero. El subdominio `feria.sevencats.com.ar` es un ejemplo que debe reemplazarse por el dominio confirmado.

**Ruta de esta entrega** · Usar la consola de Linux y el commit aprobado de `producto/definicion-inicial`. Evitar el merge a `main` durante este procedimiento. El [workflow de la demo estática](../.github/workflows/deploy-production.yml) publica automáticamente otra versión al cambiar `main`.

1. Comprobar la revisión y ensayarla en un entorno aislado.
2. En el host de destino, seguir **2A** si se instala por primera vez o **2B** si ya hay una feria Docker activa. Verificar el dominio y la configuración en el paso 3.
3. Solo durante la ventana acordada, publicar con el paso 4. Ante un fallo, consultar el paso 5 antes de reintentar. Completar la prueba del paso 6 antes de abrir al público.

| Servicio | Responsabilidad | Acceso |
|---|---|---|
| web | Nginx, React compilado y proxy de la API | En el host, solo 127.0.0.1:4188 por defecto |
| api | Node 22, sesiones y operaciones de feria | Red de Compose, puerto 3000 |
| db | PostgreSQL 17 y volumen pgdata | Solo red interna, sin publicar el puerto |
| backup | Copias diarias y comprobaciones de restauración | Volumen backups, sin puerto |

La **primera instalación** usa una base nueva. El ensayo de la PC con `npm run feria` conserva su PGlite, sus claves y sus movimientos por separado. La billetera de invitado se identifica por una cookie en el navegador. Fijar la URL definitiva antes de generar accesos y repartir carteles.

## 1. Fijar la revisión y ensayar sin publicar

Usar Linux, Git, Bash, Node 22 con npm, curl, tar, flock, Docker Engine y Compose v2 reciente (probado con 2.31). Elegir una ruta privada sin espacios, con espacio para los builds y acceso a npm y a las imágenes base. Ejecutar los bloques en orden desde una misma sesión de Bash. Ante cualquier error, detenerse.

Elegir **una** fuente en una carpeta nueva. Desde GitHub con acceso al repo privado, ejecutar

```bash
git clone --single-branch -b producto/definicion-inicial https://github.com/7-cats/tuCliente.git tuCliente-feria
```

Si se recibió el ZIP, extraerlo, cotejar el resultado de `sha256sum tuCliente-feria.bundle` con el de `LEEME.md` y clonar desde esa carpeta

```bash
git clone --single-branch -b producto/definicion-inicial tuCliente-feria.bundle tuCliente-feria
```

En ambos casos reemplazar `PEGAR_SHA_COMPLETO` por los 40 caracteres del commit comunicado por el responsable de la entrega o indicado en `LEEME.md`. Si el ensayo y el despliegue se hacen en máquinas distintas, repetir la selección de revisión y `npm ci` en el host de destino.

```bash
set -euo pipefail
cd tuCliente-feria
SHA_APROBADO='PEGAR_SHA_COMPLETO'
[[ "$SHA_APROBADO" =~ ^[0-9a-f]{40}$ ]]
git switch --detach "$SHA_APROBADO"
test "$(git rev-parse HEAD)" = "$SHA_APROBADO"
test -z "$(git status --porcelain)"
git rev-parse HEAD
npm ci --no-audit --no-fund
```

Para el ensayo aislado, desde la raíz del clon y fuera de producción, ejecutar

```bash
npm run typecheck
npm test
node --test feria/modelo.test.mjs
npm run build:feria
bash deploy/ci/ensayo.sh
```

El último comando crea su propio proyecto, claves temporales, CA de prueba y bases descartables. Usa 127.0.0.1 en 24188 y 24443. Valida HTTPS sin desactivar la verificación del certificado, permisos, compra, canje, cierre, copia, restauración, reinicio y carga. Elimina únicamente el proyecto de ensayo y sus volúmenes al terminar. Si falta un puerto, elegir otros con `FERIA_CHECK_WEB_PORT` y `FERIA_TEST_PORT`. No usar `compose.ensayo.yaml` en producción.

En un equipo equivalente al de destino, se puede repetir con 90 visitantes durante al menos 15 minutos. La prueba de carga mide la API de prueba con PostgreSQL, no la red móvil. El recorrido HTTPS se comprueba por separado.

```bash
CARGA_VISITANTES=90 CARGA_SEGUNDOS=900 CARGA_PAUSA_MS=6000 CARGA_P95_MS=2000 bash deploy/ci/ensayo.sh
```

Exigir salida cero, cero errores y cierre verificado. Ver [carga](carga-feria.md) y [resultados locales](verificacion-feria.md).

## 2. Preparar el host de destino

Acordar con Organización el dominio, los puestos, las promociones, el aporte de prueba, la ventana de cambio y quién atiende incidentes. Usar el usuario que operará Docker. Exportar la ruta absoluta del entorno, fuera del clon y del directorio público, sin espacios ni barra final. En una actualización usar **la ruta existente**. El nombre de proyecto de Compose es fijo, `tucliente-feria`.

```bash
export FERIA_ROOT=/home/tomas/dockers/tucliente-feria
docker compose version
docker compose ls --all
```

### 2A. Primera instalación

Verificar que el proyecto y sus volúmenes no existan en ese Docker. Si ya hay datos o un directorio de configuración, identificar el entorno antes de seguir. Revisar los 15 puestos, su orden en el plano y las promociones en `feria/modelo.mjs`. Se insertan al crear la base. Si hay que personalizarlos, incorporar el cambio a Git y repetir el paso 1 con el nuevo SHA **antes** de generar accesos. El despliegue usa `git archive` e ignora las ediciones locales.

Generar la configuración una sola vez con el dominio definitivo y un puerto local libre.

```bash
install -d -m 700 "$FERIA_ROOT"
npm run feria:preparar -- feria.sevencats.com.ar "$FERIA_ROOT/config" 4188
```

El directorio privado `config` contiene `feria.env`, tres contraseñas de PostgreSQL, `staff_hashes` y `Accesos.html` con 31 tarjetas (15 cajas, 15 responsables y Organización). Mantener permisos 0700 en el directorio y los permisos generados en los archivos que leen los contenedores. Guardar copia cifrada fuera del host. Entregar únicamente la tarjeta individual a su titular. El archivo completo y las claves quedan fuera de Git, los carteles públicos y los informes.

### 2B. Actualización de una feria Docker activa

1. Coordinar el corte, vaciar las filas y detener el ingreso de operaciones. Mantener las consultas HTTPS del servidor indicadas en el paso 3. Anotar el SHA activo, la hora de corte, los totales y el estado de las billeteras de control. Conservar el directorio `config`, las imágenes de la revisión anterior y los volúmenes. **Omitir `feria:preparar`**. La API rechaza los hashes de accesos que no coincidan con la base.
2. Verificar la instalación actual y el respaldo externo. Si existe `pendiente`, pasar al paso 5 antes de otro cambio.

```bash
test -r "$FERIA_ROOT/config/feria.env"
test ! -e "$FERIA_ROOT/pendiente"
cat "$FERIA_ROOT/actual"
bash deploy/operar.sh comprobar
bash deploy/operar.sh dc ps
```

3. Publicar web y API juntas siguiendo los pasos 3 y 4. La API añade automáticamente `intent` y `sellos_elegidos` al arrancar. Conserva saldos, movimientos y propuestas enviadas para aprobación. Si quedó un canje antiguo en espera sin cantidad elegida, lo cancela sin debitar y el visitante debe volver a elegir. No hace falta ejecutar SQL manual.
4. Tras verificar el SHA nuevo, recargar la web en todos los teléfonos **sin borrar cookies**, reactivar el sonido y cotejar los saldos y totales anotados. No atender con una pestaña de la versión anterior.

## 3. Dominio, proxy y HTTPS

Apuntar los registros DNS al ingreso elegido. Revisar que IPv6 también funcione si hay registro AAAA. Editar `$FERIA_ROOT/config/feria.env` sin poner contraseñas allí. Seleccionar un solo modo.

| FERIA_TLS | Cuándo usarlo | Configuración |
|---|---|---|
| `proxy` | Hay un proxy en el host | Emitir y renovar el certificado del dominio en ese proxy. Usar [plantilla Nginx](../deploy/tls/nginx-feria.conf.example) con las rutas correctas y probar `nginx -t` antes de recargar. El destino es 127.0.0.1 en FERIA_PORT. |
| `red` | El proxy existente corre en Docker | Agregar `FERIA_PROXY_NETWORK` con la red externa del proxy. Apuntar solo este dominio a `http://tucliente-feria-web:8080`. Terminar TLS en el proxy. |
| `caddy` | Host dedicado con 80 y 443 libres | [Caddy](../deploy/tls/Caddyfile) solicita y renueva HTTPS al arrancar. Permitir el acceso público a esos puertos y la salida para ACME. No usar en un host con otro proxy ocupando los puertos. |

En los modos con proxy existente, preservar el Host del dominio, sobrescribir X-Real-IP con la dirección del cliente y X-Forwarded-Proto con https, redirigir HTTP a HTTPS y excluir el sitio de cualquier caché intermedia. Evitar registrar cookies o cuerpos. No publicar la API o PostgreSQL directamente. Servir la aplicación en la raíz del dominio.

**Durante el corte y la recuperación**, permitir que el propio host resuelva el dominio y acceda por HTTPS a `/health/ready`, `/` y `/feria.js` con certificado válido. Si el proxy los bloquea, el script no puede confirmar la activación. Para comprobar la configuración de Compose sin iniciar servicios, ejecutar

```bash
bash deploy/operar.sh validar
```

## 4. Publicación manual de la feria

### Por consola para esta entrega

**Este bloque cambia la instalación de destino.** Ejecutarlo una sola vez, con autorización y en la ventana acordada. Usar la misma sesión del clon revisado con `SHA_APROBADO` y `FERIA_ROOT` definidos. Si se cambió de terminal, volver a la raíz del clon, definir de nuevo el SHA aprobado y exportar la ruta del paso 2.

```bash
set -euo pipefail
[[ "$SHA_APROBADO" =~ ^[0-9a-f]{40}$ ]]
test "$(git rev-parse HEAD)" = "$SHA_APROBADO"
test -z "$(git status --porcelain)"
test ! -e "$FERIA_ROOT/pendiente"
bash deploy/operar.sh validar
GITHUB_SHA="$SHA_APROBADO" bash deploy/operar.sh publicar
bash deploy/operar.sh comprobar
test "$(cat "$FERIA_ROOT/actual")" = "$SHA_APROBADO"
bash deploy/operar.sh dc ps
```

El script guarda cada versión en `$FERIA_ROOT/releases/<sha>` y construye las imágenes. Cuando ya hay una revisión activa, toma una copia y prueba su restauración antes de cambiar contenedores. Luego escribe `pendiente`. Exigir que `db`, `api`, `web` y `backup` estén saludables, que pasen los controles HTTP local y HTTPS del dominio y que `actual` coincida con el SHA aprobado. Registrar el SHA, la hora y el resultado. Si algo falla, mantener la atención detenida y pasar al paso 5.

### GitHub Actions para una integración futura

Usar esta alternativa solo cuando [feria.yml](../.github/workflows/feria.yml) esté en la rama predeterminada y se haya coordinado el efecto de integrar en `main` sobre la demo anterior. Evitar publicaciones simultáneas.

- Crear el entorno `feria-produccion`, restringirlo a `main`, exigir revisores y definir la variable `FERIA_ROOT`. Las contraseñas quedan en el host. El runner propio requiere las etiquetas Linux, ARM64 y tucliente-production, acceso a Docker y al directorio de configuración.
- El flujo es manual. Ejecutar primero **validar**. Para **publicar**, seleccionar `main`, introducir el SHA completo de esa rama y obtener aprobación del entorno. La verificación se ejecuta en GitHub y las imágenes se construyen en destino.

## 5. Monitoreo, copias y recuperación

### Si la publicación quedó interrumpida

Si existe `$FERIA_ROOT/pendiente`, los contenedores nuevos podrían estar atendiendo aunque `actual` todavía indique la revisión previa. En ese estado `comprobar` falla por diseño. Revisar los marcadores y el diagnóstico de la revisión pendiente antes de reintentar.

```bash
for marca in actual anterior pendiente; do
  if test -f "$FERIA_ROOT/$marca"; then
    printf '%s ' "$marca"
    cat "$FERIA_ROOT/$marca"
  fi
done
if test -f "$FERIA_ROOT/pendiente"; then
  bash deploy/operar.sh diagnostico
fi
```

- Sin `pendiente`, si existe `actual`, revisar sus servicios y logs con los comandos de operación normal. En una primera instalación sin versión estable, mantener el acceso de visitantes cerrado, resolver el fallo y verificar la revisión antes de reintentar.
- Para volver a una versión estable, comprobar el SHA completo registrado antes del corte, el esquema, las operaciones recientes y que se conserven su directorio de release y sus imágenes locales. `volver` usa `--no-build` y conserva la base. Si la revisión anterior permitía a caja cambiar la cantidad, mantener bloqueadas las operaciones hasta recuperar la validación del visitante.
- Con el tráfico de visitantes detenido y las rutas HTTPS del paso 3 disponibles, ejecutar `bash deploy/operar.sh volver SHA_ESTABLE_COMPLETO` reemplazando el argumento por el SHA verificado. Ejecutar `bash deploy/operar.sh comprobar`, comprobar `actual` y cotejar los saldos. También se puede confirmar así una revisión pendiente ya construida tras corregir un fallo externo de DNS o TLS y verificar su estado. Nunca editar los marcadores a mano.
- Si la base es incompatible o hay dudas sobre movimientos posteriores al corte, restaurar en una base separada y conciliar antes de reabrir. Conservar los volúmenes originales.

### Operación normal con revisión confirmada

```bash
bash deploy/operar.sh dc ps
bash deploy/operar.sh dc logs --tail 60 api backup
bash deploy/operar.sh dc exec -T backup sh /ops/backup.sh
bash deploy/operar.sh dc exec -T backup sh /ops/test-restore.sh latest
```

- `/health/live` comprueba Nginx y `/health/ready` atraviesa el proxy, la API y la base. La API informa cada minuto solicitudes, errores 5xx y respuestas lentas. Los servicios reinician al salir con `unless-stopped`. Un contenedor marcado unhealthy requiere investigación. No hay reinicios destructivos por una caída puntual de la base.
- Para control cada dos minutos, adaptar [monitor.service](../deploy/monitor.service) al usuario y la ruta reales, instalarlo como `/etc/systemd/system/tucliente-feria.service` y [monitor.timer](../deploy/monitor.timer) como `/etc/systemd/system/tucliente-feria.timer`. Ejecutar `systemctl daemon-reload`, `systemctl enable --now tucliente-feria.timer` y revisar `journalctl -u tucliente-feria.service`. Vincular los fallos al canal de alertas del equipo y agregar un control externo del HTTPS. El paquete no envía mensajes por su cuenta.
- La copia diaria se guarda en un volumen privado del host y se retiene 14 días por defecto. Es una copia local sin cifrar. Configurar además una réplica externa cifrada y probar la recuperación fuera del host. El [procedimiento de restauración](../deploy/backup/README.md) crea una base nueva. En esa guía, `dc` equivale a `bash deploy/operar.sh dc`. Para cambiar de base, actualizar PGDATABASE en feria.env y recrear api y backup. No borrar los volúmenes durante las actualizaciones.

## 6. Antes de invitar visitantes

### Prueba de dos puestos en el entorno de ensayo

Usar una edición sin movimientos, un invitado nuevo, aporte del 5% y sellos de $500. Hacer el recorrido en un iPhone y un Android con distintos navegadores para cada rol. **Los saldos persisten entre ediciones.** Evitar cargar compras de ensayo en la base del evento. El [recorrido descargable](tuCliente-dos-pantallas.html) muestra otro ejemplo en ocho pasos con la vista de cliente y caja. Abrir el HTML localmente y usar los QR impresos por Organización para las pruebas reales.

1. Tocar **Activar sonido** en ambas cajas. Mantener las páginas visibles y los equipos desbloqueados. Abrir el QR de A debe dejar la fila vacía. Tocar **Enviar a caja** con cero sellos. Debe llegar el mismo turno con aviso visual y timbre.
2. A carga $12.000. El visitante aprueba en su celular y recibe $540 de crédito. Volver a abrir la web en el mismo navegador sin registrarse y comprobar que conserva un sello y $40 de avance.
3. Escanear B, elegir un sello y enviar. Caja debe ver $500 de descuento sin poder cambiar la cantidad. Probar un importe de $400 y verificar que no permite solicitar la aprobación. Desde el visitante, cambiar a cero y luego a uno mientras espera. El número de turno se conserva y el timbre no se repite.
4. B carga el total original de $6.000. El visitante ve $5.500 por pagar y $247,50 de crédito automático. Al aprobar una vez, cotejar los resultados siguientes. El cierre no ejecuta transferencias.

| Control | Resultado esperado |
|---|---|
| Billetera del visitante | $287,50 de avance y cero sellos completos |
| Puesto A | $600 a pagar |
| Puesto B | $225 a cobrar |
| Seven Cats | $87,50 de comisión bruta |

5. Rechazar otra operación y comprobar que el saldo no cambia. Cortar y recuperar la conexión. Antes de repetir una carga, cotejar el turno y el historial en ambos equipos. Cerrar la edición de prueba con las filas vacías y revisar el CSV.

### Lista de apertura en el predio

- [ ] Confirmar dominio, HTTPS, SHA activo, servicios saludables, copia restaurable, responsable de guardia y conexión alternativa.
- [ ] En Organización, verificar nombres, puestos activos y promociones. Acordar el valor de **Aporte de prueba** antes de abrir. Arranca en 5% y se puede cambiar entre 0% y 10% sin turnos activos. Con 5% y la comisión del 10% sobre el aporte, el crédito equivale al 4,5% de lo pagado en dinero. Si los sellos cubren todo, el crédito nuevo es cero.
- [ ] Imprimir los 15 QR públicos desde Organización en el dominio definitivo. Probar cada uno desde datos móviles y cotejar el nombre del puesto. Descartar los que apunten a una IP de ensayo. Nunca exponer las tarjetas privadas de acceso.
- [ ] En cada caja recargar la web y tocar **Activar sonido**. Revisar el volumen, mantener la pestaña visible y verificar la fila si falla la señal. Ver [avisos de caja](../feria/PILOTO.md#avisos-de-caja).
- [ ] Mantener la leyenda de simulación. Ante una clave expuesta, pausar el puesto y escalar al operador. Antes de otorgar valor real falta resolver el cobro efectivo, la reversión, el tratamiento de datos, la recuperación y revocación de accesos y la liquidación económica.
