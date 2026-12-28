# tuCliente · Entrega de la feria

**Alcance** — Demo en Internet con 15 puestos, invitados sin registro y sellos de prueba. No mueve dinero. El despliegue real queda a cargo del operador. Esta guía usa `feria.sevencats.com.ar` como ejemplo de subdominio independiente. No se reservó ni modificó ese dominio.

| Servicio | Responsabilidad | Acceso |
|---|---|---|
| web | Nginx, React compilado y proxy de la API | En el host, solo 127.0.0.1:4188 por defecto |
| api | Node 22, sesiones y operaciones de feria | Red de Compose, puerto 3000 |
| db | PostgreSQL 17 y volumen pgdata | Solo red interna, sin publicar el puerto |
| backup | Copias diarias y comprobaciones de restauración | Volumen backups, sin puerto |

El despliegue Docker arranca con una **base nueva**. No importa los accesos, las cookies ni los movimientos ficticios de la PC. El ensayo con `npm run feria` conserva su PGlite por separado. El dominio y el navegador identifican las cookies, de modo que hay que fijar la URL definitiva antes de repartir carteles. La API no recibe la clave del superusuario ni las claves privadas de los puestos.

## 1. Ensayar sin publicar

Si recibiste el archivo de entrega, podés clonar la revisión completa sin acceso a GitHub. Si ya tenés el repo, usá el SHA revisado en vez de crear otra copia.

```bash
git clone -b producto/definicion-inicial tuCliente-feria.bundle tuCliente-feria
cd tuCliente-feria
git rev-parse HEAD
```

Usar un checkout de Git, Node 22 con npm, Bash, Docker Engine con Compose v2 reciente y espacio para los builds. En Linux se necesitan también Git, curl, tar y flock. Se probó Compose 2.31. Evitar la red de producción. En la raíz del proyecto ejecutar

```bash
npm ci --no-audit --no-fund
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

## 2. Preparación a cargo del operador

1. Confirmar el host Linux, una ventana de cambio, acceso del operador a Docker, el subdominio y quién atiende incidentes. Verificar que no haya otro proyecto Docker llamado `tucliente-feria`. Usar el usuario del runner para preparar la configuración. Los ejemplos usan la ruta del entorno dedicado sin barra final.
2. Revisar los 15 puestos de ejemplo en `feria/modelo.mjs`, su orden en el plano, el aporte y las promociones. Los puestos y las promociones se insertan una sola vez en la base vacía. Para personalizar, ajustar los datos de ejemplo antes de generar los accesos y crear la primera base. Los cambios posteriores de promoción se hacen como responsable. El aporte inicial del 5% sigue siendo de prueba.
3. Generar secretos **una vez** desde un checkout confiable del commit que se va a activar, con dependencias instaladas. No ejecutar en un directorio web. El directorio padre debe existir y ser privado.

```bash
export FERIA_ROOT=/home/tomas/dockers/tucliente-feria
install -d -m 700 "$FERIA_ROOT"
npm run feria:preparar -- feria.sevencats.com.ar "$FERIA_ROOT/config" 4188
```

Se crean `feria.env`, tres contraseñas de PostgreSQL, los hashes de los 31 accesos operativos y `Accesos.html` en un directorio 0700. Los archivos individuales montados por Compose deben poder leerse con los usuarios de los contenedores. Mantener el directorio cerrado a otros usuarios. Las claves no se imprimen en los logs. El generador rechaza un directorio existente. **No regenerar la configuración para actualizar**. Respaldarla cifrada fuera del servidor. Compartir cada tarjeta privada solo con quien la usará. No subir esos archivos a GitHub ni adjuntarlos al informe de la feria.

## 3. Dominio, proxy y HTTPS

Apuntar los registros DNS al ingreso elegido. Revisar que IPv6 también funcione si hay registro AAAA. Editar `$FERIA_ROOT/config/feria.env` sin poner contraseñas allí. Seleccionar un solo modo.

| FERIA_TLS | Cuándo usarlo | Configuración |
|---|---|---|
| `proxy` | Hay un proxy en el host | Emitir y renovar el certificado del dominio en ese proxy. Usar [plantilla Nginx](../deploy/tls/nginx-feria.conf.example) con las rutas correctas y probar `nginx -t` antes de recargar. El destino es 127.0.0.1 en FERIA_PORT. |
| `red` | El proxy existente corre en Docker | Agregar `FERIA_PROXY_NETWORK` con la red externa del proxy. Apuntar solo este dominio a `http://tucliente-feria-web:8080`. Terminar TLS en el proxy. |
| `caddy` | Host dedicado con 80 y 443 libres | [Caddy](../deploy/tls/Caddyfile) solicita y renueva HTTPS al arrancar. Permitir el acceso público a esos puertos y la salida para ACME. No usar en un host con otro proxy ocupando los puertos. |

En los modos con proxy existente, preservar el Host del dominio, sobrescribir X-Real-IP con la dirección del cliente y X-Forwarded-Proto con https, redirigir HTTP a HTTPS y excluir el sitio de cualquier caché intermedia. Evitar registrar cookies o cuerpos. No publicar la API o PostgreSQL directamente. Verificar el dominio en `feria.env` antes de generar o distribuir accesos. No configurar la aplicación bajo una subcarpeta.

```bash
bash deploy/operar.sh validar
```

## 4. Publicación manual de la feria

El archivo [feria.yml](../.github/workflows/feria.yml) usa solo `workflow_dispatch`. La opción predeterminada **validar** ejecuta pruebas en un runner de GitHub. La opción **publicar** exige el SHA completo de la revisión de main, validación previa y el entorno `feria-produccion`. No se publica por push con este workflow.

**Atención al integrar con main.** El [workflow anterior](../.github/workflows/deploy-production.yml) publica automáticamente la demo estática cuando se modifica main. Coordinar esa integración con el responsable. No realiza el despliegue de la feria. Si no se desea modificar ahora la demo estática, se puede activar la rama revisada por consola desde un checkout aislado y posponer la integración.

- En GitHub crear el entorno `feria-produccion`, restringirlo a main, configurar revisores obligatorios y la variable `FERIA_ROOT` con la ruta anterior. No cargar contraseñas de la base en Actions. El runner propio requiere las etiquetas Linux, ARM64 y tucliente-production, acceso a Docker y al directorio de configuración.
- Una vez disponible el workflow en la rama predeterminada, ejecutar primero **validar**. El responsable selecciona después **publicar** sobre main, introduce el SHA completo y obtiene la aprobación del entorno. La verificación usa la máquina hospedada y la compilación de publicación se hace en el host de destino.
- Alternativa por consola para el operador autorizado, desde la raíz del checkout revisado con `FERIA_ROOT` exportado. Elegir una vía y evitar ejecuciones simultáneas.

```bash
git status --short
git rev-parse HEAD
# Tras cotejar el SHA con la entrega y solo para realizar el despliegue real:
bash deploy/operar.sh publicar
bash deploy/operar.sh comprobar
```

El script utiliza un archivo de Git del SHA seleccionado. No incluye cambios sin commit. Guarda las versiones bajo `$FERIA_ROOT/releases`, etiqueta las imágenes de aplicación con el SHA, toma y prueba una copia antes de actualizar una instalación activa y valida HTTPS antes de escribir el marcador `actual`. Planificar una interrupción breve. Si falla después de arrancar contenedores, la versión nueva puede estar atendiendo tráfico aunque no se haya confirmado. Consultar `bash deploy/operar.sh diagnostico` y el archivo `pendiente`. No repetir a ciegas.

## 5. Monitoreo, copias y recuperación

```bash
bash deploy/operar.sh dc ps
bash deploy/operar.sh dc logs --tail 60 api backup
bash deploy/operar.sh dc exec -T backup sh /ops/backup.sh
bash deploy/operar.sh dc exec -T backup sh /ops/test-restore.sh latest
```

- `/health/live` comprueba Nginx y `/health/ready` atraviesa el proxy, la API y la base. La API informa cada minuto solicitudes, errores 5xx y respuestas lentas. Los servicios reinician al salir con `unless-stopped`. Un contenedor marcado unhealthy requiere investigación. No hay reinicios destructivos por una caída puntual de la base.
- Para control cada dos minutos, adaptar [monitor.service](../deploy/monitor.service) al usuario y la ruta reales, instalarlo como `/etc/systemd/system/tucliente-feria.service` y [monitor.timer](../deploy/monitor.timer) como `/etc/systemd/system/tucliente-feria.timer`. Ejecutar `systemctl daemon-reload`, `systemctl enable --now tucliente-feria.timer` y revisar `journalctl -u tucliente-feria.service`. Vincular los fallos al canal de alertas del equipo y agregar un control externo del HTTPS. El paquete no envía mensajes por su cuenta.
- La copia diaria se guarda en un volumen privado del host y se retiene 14 días por defecto. Es una copia local sin cifrar. Configurar además una réplica externa cifrada y probar la recuperación fuera del host. El [procedimiento de restauración](../deploy/backup/README.md) crea una base nueva. En esa guía, `dc` equivale a `bash deploy/operar.sh dc`. Para cambiar de base, actualizar PGDATABASE en feria.env y recrear api y backup. No borrar los volúmenes durante las actualizaciones.
- Si la nueva versión falla, cerrar temporalmente la entrada en el proxy. Revisar `actual`, `anterior` y `pendiente`, la compatibilidad del esquema y las operaciones posteriores al último respaldo. Con el SHA completo de la versión estable, usar `bash deploy/operar.sh volver SHA_COMPLETO`. Recupera los contenedores conservando la base. Si hay cambios incompatibles, restaurar aparte y conciliar primero. En la primera instalación sin versión anterior, mantener cerrado el subdominio hasta corregir el problema.

## 6. Antes de invitar visitantes

- [ ] Escanear desde datos móviles y verificar un QR de cada puesto. Imprimir desde Organización en el dominio definitivo. Descartar carteles que apunten a una IP de ensayo.
- [ ] Actualizar web y API juntas, preferentemente con las filas vacías. La migración conserva los saldos y las propuestas pendientes de aprobación. Los turnos de canje antiguos que todavía esperaban una cantidad se cancelan sin movimiento. Esos visitantes deben volver a elegir desde el celular. Recargar la web en los dispositivos de prueba.
- [ ] En cada caja tocar **Activar sonido** con la página visible y verificar el timbre. Abrir el QR sin enviar debe dejar la fila intacta. Al tocar **Enviar a caja**, cotejar el número de turno y el descuento. Cambiar la cantidad desde el celular del visitante y comprobar que caja la recibe sin editarla ni repetir el timbre. Ver [guía de caja](../feria/PILOTO.md#avisos-de-caja).
- [ ] Probar con un iPhone y un Android. Confirmar una operación solo una vez, rechazar otra, cortar la señal, recuperar la sesión, canjear en otro puesto y cerrar la edición.
- [ ] En una edición vacía con 5% de aporte de ejemplo, simular $12.000 y luego $6.000 usando un sello. Deben quedar $287,50 en la billetera, $600 a pagar en A, $225 a cobrar en B y $87,50 de comisión bruta.
- [ ] Comprobar respaldo, responsable de guardia, conectividad de contingencia y cómo pausar la feria. Reemplazar los accesos de prueba comprometidos antes de abrir. Limitar el acceso a los archivos privados al personal autorizado.
- [ ] Mantener la leyenda de simulación. Antes de otorgar valor real falta resolver el cobro efectivo antes de acreditar, la reversión, el tratamiento de datos, la recuperación y revocación de accesos y la liquidación económica.
