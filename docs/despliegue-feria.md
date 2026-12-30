# tuCliente · Despliegue de la feria

**Cada push a `main`, incluido un merge, inicia el despliegue de la feria en [tucliente.sevencats.com.ar](https://tucliente.sevencats.com.ar/).** El piloto admite 15 puestos, invitados sin registro y sellos de prueba. Usar datos ficticios. La aplicación no cobra ni transfiere dinero.

**Migración de cobros.** Hacé la copia previa y verificá su restauración. El arranque crea las tablas de membresías en el esquema `piloto` y conserva accesos, ventas y billeteras. Los puestos sin contrato quedan en prueba. Confirmá con Superadmin que aparezcan 15 cuentas en **Cobros** y con un responsable que **Administración → Mi membresía** muestre únicamente su puesto. Evitá activar puestos operativos para probar el despliegue. El alta inmediata genera una cuota y pausa el programa hasta cubrirla.

La API revisa vencimientos al iniciar, cada minuto y al operar. Verificá que el reloj esté sincronizado. No hay que configurar tareas externas ni credenciales bancarias. Los controles de restauración comparan también cuotas, contratos, cierres, pagos, eventos y gestiones. Una copia anterior al cambio sigue siendo verificable. Consultá la [guía de cobranzas](cobros-membresias.md) para el ensayo separado.

| Tarea | Procedimiento |
|---|---|
| Publicar una actualización | Revisar el cambio y seguir el paso 1. |
| Preparar por primera vez el servidor o migrar la demo estática | Completar el paso 2 y la [instalación del servicio automático](../deploy/automatico/README.md) antes de integrar el cambio. |
| Confirmar qué versión está activa | Paso 3. |
| Resolver un fallo o volver atrás | Paso 4. |
| Probar el flujo antes de abrir la feria | Pasos 5 y 6. |

## 1. Publicar un cambio desde GitHub

1. Acordar una ventana de actualización con Organización. Vaciar las filas, detener el ingreso de operaciones, registrar los totales de control y verificar la última copia externa. Restringir la escritura en `main` y la modificación de los flujos de Actions a personas de confianza.
2. Revisar el cambio en una rama. Para ensayar antes del merge, usar **Run workflow → validar** en [Actions](https://github.com/7-cats/tuCliente/actions/workflows/feria.yml) o seguir el paso 5. Integrar la revisión acordada a `main`. Anotar el SHA completo del commit resultante en `main`.
3. Seguir **verificar** y **publicar** en [Actions](https://github.com/7-cats/tuCliente/actions/workflows/feria.yml). Confirmar el SHA y la disponibilidad en el paso 3. Si falla alguna etapa, ir al paso 4 antes de volver a intentar.
4. Recargar la web en cada teléfono **sin borrar las cookies**, reactivar el sonido y cotejar saldos y totales. Reanudar la atención cuando todos tengan la versión nueva.

### Cómo se activa la publicación

[El flujo de GitHub](../.github/workflows/feria.yml) ejecuta los controles de tipos, las pruebas, la compilación y el ensayo de Docker en Ubuntu en GitHub. El servidor consulta el repositorio público. Solo acepta el SHA de `main` que tenga **verificar** aprobado y **publicar** en curso. Las claves del servidor y de los puestos quedan fuera del repositorio y de Actions.

El servidor construye las imágenes de la revisión seleccionada. En cada actualización de una instalación activa guarda una copia de la base y prueba su restauración antes de cambiar los contenedores. El flujo espera que la revisión nueva y la API respondan por HTTPS. El paso **verificar** por sí solo no acredita la publicación.

**Para reintentar manualmente** tras corregir un fallo, revisar primero los marcadores del paso 4. En Actions elegir **Run workflow**, rama `main`, acción **publicar** e ingresar el SHA completo actual de `main`. La acción **validar** ejecuta únicamente las pruebas. Evitar ejecuciones simultáneas.

## 2. Preparar el servidor y la primera migración

El piloto usa Docker sin privilegios bajo una cuenta exclusiva del servicio. La entrada HTTPS existente de Cloudflare dirige el dominio al puerto local. Solo se publica la web. La API y PostgreSQL quedan dentro de las redes de Docker Compose.

| Servicio | Función |
|---|---|
| `web` | Nginx y React. Recibe el tráfico de `127.0.0.1:8184` y deriva las consultas de la API. |
| `api` | Node 22, sesiones, permisos y operaciones de la feria. |
| `db` | PostgreSQL 17 y volumen persistente `pgdata`. |
| `backup` | Copias diarias y pruebas de restauración en el volumen `backups`. |

### Configuración inicial

Usar una sesión de la cuenta del servicio con su Docker sin privilegios. Los ejemplos suponen el clon en `$HOME/tuCliente` y un directorio privado `$HOME/feria` fuera del clon y del directorio público. Consultar la [instalación del servicio automático](../deploy/automatico/README.md) para los requisitos y las unidades de systemd. El temporizador necesita una configuración existente y nunca genera los accesos.

```bash
cd "$HOME/tuCliente"
export FERIA_ROOT="$HOME/feria"
docker compose version
docker compose ls --all
docker volume ls --filter label=com.docker.compose.project=tucliente-feria
```

**Si ya hay configuración, contenedores o volúmenes de la feria, conservarlos.** Verificar que pertenezcan al entorno correcto. Evitar regenerar las claves o cambiar la ruta de los secretos. La API rechaza los hashes que no coincidan con la base.

Para una instalación nueva, confirmar dominio, 15 puestos, orden del plano y promociones. Se cargan desde `feria/modelo.mjs` al crear la base. Incorporar a Git los cambios necesarios antes de generar accesos. La publicación lee el commit con `git archive`. La base de la PC de ensayo y los datos de la antigua demo estática permanecen separados.

Generar la configuración **una sola vez** con Node 22 y las dependencias instaladas en la revisión acordada. Si ya se completó este paso durante el aprovisionamiento, pasar directamente a la validación.

```bash
install -d -m 700 "$FERIA_ROOT"
npm run feria:preparar -- tucliente.sevencats.com.ar "$FERIA_ROOT/config" 8184
```

El directorio privado `config` contiene `feria.env`, tres contraseñas de PostgreSQL, `staff_hashes` y `Accesos.html` con 31 tarjetas (15 cajas, 15 responsables y Organización). Las instalaciones nuevas generan aparte `Superadmin.html` para Seven Cats. Mantener permisos 0700 en el directorio y los permisos generados en los archivos que leen los contenedores. Guardar copia cifrada fuera del host. Entregar únicamente la tarjeta individual a su titular. El archivo completo y las claves quedan fuera de Git, los carteles públicos y los informes.

Si se pierde o se expone el acceso de una caja, un responsable, Organización o Superadmin, seguir la [guía de rotación individual](rotar-responsable.md). Cuando existe `config/.rotacion.json`, completar la recuperación antes de publicar o volver a una versión anterior. Nunca borrar ese archivo para desbloquear un despliegue.

### Configurar las cuentas de la feria

**Acceso interno en instalaciones existentes.** Se conservan las credenciales de los 31 operadores. Tras desplegar la revisión compatible, realizar el [alta única del Superadmin](superadmin-feria.md#instalación-existente). Sin esa cuenta la feria puede operar y el panel privado de Seven Cats queda inaccesible. Resguardar juntos el archivo actualizado de hashes y la base. No volver a una revisión que solo admite 31 accesos después de habilitar la nueva cuenta.

**Usuario y contraseña.** La migración amplía `piloto.feria_cuentas` sin cambiar los saldos. Cada miembro del equipo ingresa con su tarjeta privada y crea su contraseña en **Mi cuenta**. Al guardar, se invalidan su tarjeta y las demás sesiones. Verificá el ingreso por usuario y los permisos de cada rol en navegadores separados. Conservá los archivos privados. Antes de una restauración o reversión, revisá las [precauciones de la guía de cuentas](usuarios-feria.md#instalación-y-continuidad). Una versión antigua podría volver a aceptar tarjetas ya desactivadas.

Los clientes pueden usar un usuario o correo y contraseña, o entrar como invitados. Los visitantes con códigos anteriores pueden [cambiar su acceso](../feria/PILOTO.md#guardar-los-sellos-y-volver-a-entrar). La versión de ensayo aún no envía mensajes de verificación ni permite recuperar contraseñas por correo.

Para ofrecer Google, seguir estos pasos antes del despliegue.

1. Crear o elegir un [cliente OAuth de tipo aplicación web en Google Cloud](https://developers.google.com/identity/gsi/web/guides/get-google-api-clientid). Configurar el consentimiento y los usuarios de prueba que correspondan. Agregar `https://tucliente.sevencats.com.ar` como origen autorizado de JavaScript, sin ruta ni fragmento. Para otro entorno, registrar su propio origen. El botón usa una ventana emergente.
2. Agregar o actualizar una sola línea `FERIA_GOOGLE_CLIENT_ID=` en `$FERIA_ROOT/config/feria.env`. A continuación del signo igual va el ID público terminado en `.apps.googleusercontent.com`. No se usa el secreto del cliente. Dejar la variable vacía oculta el botón. Si se desactiva, quienes se registraron exclusivamente con Google quedarán sin ese método de ingreso.
3. Permitir la salida HTTPS de la API a `https://www.googleapis.com/oauth2/v3/certs` para [verificar las credenciales](https://developers.google.com/identity/gsi/web/guides/verify-google-id-token). El proxy debe conservar las políticas CSP y COOP de la web para el botón de `accounts.google.com`. Evitar el registro de contraseñas, credenciales y cookies. Los intentos de acceso duran diez minutos y se mantienen en la única instancia de la API del piloto.
4. Ejecutar `bash deploy/operar.sh validar` antes de aplicar el cambio. La publicación también revisa el formato y las líneas duplicadas antes de construir los contenedores. Si la versión compatible ya está activa y solo cambió el ID, en la ventana de mantenimiento ejecutar `bash deploy/operar.sh dc up -d --no-deps --no-build --force-recreate --wait api` y `bash deploy/operar.sh comprobar`. Recargar la web para generar un intento nuevo.
5. Ejecutar `bash deploy/operar.sh comprobar-google` en el servidor. Este diagnóstico compara la configuración con la API pública por HTTPS y, cuando Google está activo, comprueba la presencia del código de un solo uso y la cookie segura. No abre sesiones ni genera movimientos. Si el ID difiere, revisar el dominio y si se recreó la API después del cambio.
6. **Confirmar con una cuenta de prueba real autorizada en Google Cloud.** Desde el dominio HTTPS, entrar como invitado, aprobar una compra de prueba y elegir **Crear una cuenta → Continuar con Google**. Abrir otro navegador sin cookies, entrar con esa misma identidad y cotejar los sellos, el saldo parcial y los movimientos. Para vincular una cuenta que ya tiene contraseña, ingresar primero por correo y elegir **Vincular mi cuenta de Google**. Las pruebas automáticas usan identidades simuladas. Solo el ingreso real permite confirmar los permisos del proyecto y el origen autorizado en Google.

### Validar la entrada HTTPS y coordinar el cambio

- Verificar que `feria.env` use `FERIA_DOMAIN=tucliente.sevencats.com.ar`, `FERIA_PORT=8184` y `FERIA_TLS=proxy`. Ejecutar `bash deploy/operar.sh validar` para revisar Compose sin iniciar los servicios.
- Preservar el dominio al reenviar las solicitudes, redirigir HTTP a HTTPS y excluir la aplicación de la caché. Evitar registrar cookies o cuerpos. Durante el cambio, mantener disponibles con certificado válido `/`, `/feria.js`, `/deploy-revision.txt` y `/health/ready` para el servidor y GitHub.
- El primer cambio requiere coordinar el uso del puerto entre la demo estática y la feria. Conservar la configuración y la imagen de la demo, detener solo ese sitio cuando corresponda liberar el puerto y dejarlo detenido tras verificar la feria. Mantener los demás proyectos y el ingreso compartido en servicio.
- Al actualizar una feria existente, web y API cambian juntas. La migración automática agrega `intent` y `sellos_elegidos`. Conserva saldos y movimientos. No vuelve a facturar operaciones viejas. Si una propuesta pendiente descontaba la comisión anterior, se cancela sin débito y hay que volver a pedirla. Si quedó un canje antiguo en espera sin cantidad elegida, lo cancela sin debitar y el visitante debe volver a elegir.

## 3. Confirmar la versión y revisar el estado

Desde cualquier equipo con Bash y curl, reemplazar `PEGAR_SHA_COMPLETO` con los 40 caracteres del commit que activó el flujo en `main`. Exigir que la revisión coincida y que el estado incluya `"ok":true`.

```bash
set -euo pipefail
SHA_APROBADO='PEGAR_SHA_COMPLETO'
[[ "$SHA_APROBADO" =~ ^[0-9a-f]{40}$ ]]
URL=https://tucliente.sevencats.com.ar
test "$(curl -fsS --max-time 15 "$URL/deploy-revision.txt?revision=$SHA_APROBADO")" = "$SHA_APROBADO"
curl -fsS --max-time 15 "$URL/health/ready" | grep -F '"ok":true'
```

En el VPS, usar la cuenta de servicio. Verificar que `actual` coincida con el SHA esperado y que `web`, `api`, `db` y `backup` estén saludables.

```bash
cd "$HOME/tuCliente"
export FERIA_ROOT="$HOME/feria"
systemctl --user list-timers --all tucliente-deploy.timer
journalctl --user -u tucliente-deploy.service -n 60 --no-pager
cat "$FERIA_ROOT/actual"
bash deploy/operar.sh comprobar
bash deploy/operar.sh dc ps
```

El clon refleja el código de trabajo del servicio. Usar el marcador `actual` y la revisión pública para identificar la versión en uso. Un fallo de HTTPS después de arrancar los contenedores puede dejar la revisión nueva funcionando sin confirmar.

## 4. Diagnóstico, vuelta atrás y respaldo

### Si el despliegue falla

Si falla **verificar**, revisar su registro antes de integrar una corrección. Si falla **publicar**, contrastar la revisión pública, el temporizador, los logs y los marcadores. Mantener las operaciones pausadas si hay dudas sobre la versión o la base.

```bash
cd "$HOME/tuCliente"
export FERIA_ROOT="$HOME/feria"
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

Si existe `pendiente`, el control `comprobar` falla por diseño. Conservar los marcadores y diagnosticar el estado de los contenedores antes de tomar otra acción. Si solo existe `actual`, revisar `bash deploy/operar.sh dc logs --tail 60 api backup web`.

### Volver a una versión estable

1. Detener las nuevas publicaciones y el ingreso de operaciones. Ejecutar `systemctl --user disable --now tucliente-deploy.timer`. Comprobar con `systemctl --user status tucliente-deploy.service` que terminó la ejecución en curso. Detener el temporizador deja que un despliegue ya iniciado termine.
2. En la primera migración, si todavía no hay una versión estable de feria, coordinar con el operador la liberación del puerto y el arranque de la demo estática conservada. Mantener los datos de feria y sus volúmenes. La demo estática carece de acceso a esas billeteras.
3. Para una feria ya activa, comprobar el SHA completo de la versión estable registrada antes del corte, la compatibilidad del esquema y las operaciones posteriores. Conservar `$FERIA_ROOT/releases/<sha>` y las imágenes correspondientes. `volver` usa `--no-build` y conserva la base.
4. Con las rutas HTTPS disponibles, ejecutar `bash deploy/operar.sh volver SHA_ESTABLE_COMPLETO` con el SHA verificado. Repetir el paso 3 y cotejar saldos antes de reabrir. Si hay incompatibilidades, restaurar en una base separada y conciliar las operaciones.
5. Reactivar el temporizador con `systemctl --user enable --now tucliente-deploy.timer` **solo cuando `main` ya tenga la corrección**. Si ya terminó la ejecución de Actions para esa revisión, usar el reintento manual del paso 1. Confirmar de nuevo la versión pública.

### Copias de seguridad y monitoreo

```bash
bash deploy/operar.sh dc exec -T backup sh /ops/backup.sh
bash deploy/operar.sh dc exec -T backup sh /ops/test-restore.sh latest
```

La copia diaria se guarda en un volumen privado del host y se retiene 14 días por defecto. Es una copia local sin cifrar. Configurar una réplica externa cifrada y probar la recuperación fuera del host. El [procedimiento de restauración](../deploy/backup/README.md) crea una base nueva. En esa guía, `dc` equivale a `bash deploy/operar.sh dc`. Al cambiar de base, actualizar `PGDATABASE` en `feria.env` y recrear API y backup.

Configurar alertas externas sobre HTTPS y la respuesta de `/health/ready`, que atraviesa el proxy, la API y la base. `/health/live` comprueba Nginx. Los servicios se reinician al salir con `unless-stopped`. Investigar cualquier contenedor marcado como no saludable.

## 5. Ensayar sin publicar

En un clon limpio y fuera de producción, usar Linux, Git, Bash, Node 22 con npm, Python 3, Docker Engine y Compose reciente. Elegir una ruta sin espacios, con espacio para los builds y acceso a npm y a las imágenes base. Desde la raíz del proyecto ejecutar

```bash
set -euo pipefail
npm ci --no-audit --no-fund
npm run typecheck
npm test
node --test feria/modelo.test.mjs
python3 -m unittest discover -s deploy/automatico -p 'test_*.py'
python3 -B -m unittest discover -s deploy -p test_rotar.py
npm run build:feria
python3 -m pip install playwright==1.52.0
python3 -B feria/escaner.test.py
python3 -B feria/acceso.test.py
FERIA_PROBAR_CHROME=1 bash deploy/ci/ensayo.sh
```

El último comando crea su propio proyecto, claves temporales, CA de prueba y bases descartables. Usa 127.0.0.1 en 24188 y 24443. Valida HTTPS, permisos, compra, canje, cierre, copia, restauración, reinicio y carga. Con Google Chrome instalado y `FERIA_PROBAR_CHROME=1`, verifica que la imagen de Docker muestre la portada en dos tamaños de pantalla. En GitHub este control es obligatorio y se repite sobre la URL pública tras publicar. El ensayo elimina su proyecto y sus volúmenes al terminar. Si falta un puerto, elegir otros con `FERIA_CHECK_WEB_PORT` y `FERIA_TEST_PORT`. No usar `compose.ensayo.yaml` en producción.

En un equipo equivalente al de destino, se puede repetir con 90 visitantes durante al menos 15 minutos. La prueba de carga mide la API de prueba con PostgreSQL. El recorrido HTTPS y la conectividad móvil se comprueban por separado.

```bash
CARGA_VISITANTES=90 CARGA_SEGUNDOS=900 CARGA_PAUSA_MS=6000 CARGA_P95_MS=2000 bash deploy/ci/ensayo.sh
```

Exigir salida cero, cero errores y cierre verificado. Ver [carga](carga-feria.md) y [resultados locales](verificacion-feria.md).

## 6. Antes de invitar visitantes

### Prueba de dos puestos en el entorno de ensayo

Usar una base de ensayo nueva con ambos puestos en Inicial, un invitado nuevo, aporte del 5% y sellos de $500. Hacer el recorrido en un iPhone y un Android con distintos navegadores para cada rol. **Los saldos persisten entre ediciones.** Evitar cargar compras de ensayo en la base del evento. El [recorrido descargable](tuCliente-dos-pantallas.html) muestra otro ejemplo en ocho pasos con la vista de cliente y caja. Abrir el HTML localmente y usar los QR impresos por Organización para las pruebas reales.

1. Tocar **Activar sonido** en ambas cajas. Mantener las páginas visibles y los equipos desbloqueados. Abrir el QR de A debe dejar la fila vacía. Tocar **Enviar a caja** con cero sellos. Debe llegar el mismo turno con aviso visual y timbre.
2. A carga $12.000. El visitante aprueba en su celular y recibe $600 de crédito. Volver a abrir la web en el mismo navegador sin registrarse y comprobar que conserva un sello y $100 de avance.
3. Escanear B, elegir un sello y enviar. Caja debe ver $500 de descuento sin poder cambiar la cantidad. Probar un importe de $400 y verificar que no permite solicitar la aprobación. Desde el visitante, cambiar a cero y luego a uno mientras espera. El número de turno se conserva y el timbre no se repite.
4. B carga el total original de $6.000. El visitante ve $5.500 por pagar y $275 de crédito automático. Al aprobar una vez, cotejar los resultados siguientes. El cierre no ejecuta transferencias.

| Control | Resultado esperado |
|---|---|
| Billetera del visitante | $375 de avance y cero sellos completos |
| Puesto A | Emitió $600 y su renovación estimada es de $10.000 |
| Puesto B | Emitió $275, aceptó $500 y su renovación estimada es de $9.500 |
| Seven Cats | $10.000 en tarifas por A y B. Con 15 planes Inicial se muestran $75.000 de tarifas y $150.000 de cuotas antes de descuentos. Con solo este canje, la renovación de la red suma $149.500. |

5. Rechazar otra operación y comprobar que el saldo no cambia. Cortar y recuperar la conexión. Antes de repetir una carga, cotejar el turno y el historial en ambos equipos. Cerrar la edición de prueba con las filas vacías. Con Superadmin, revisar el CSV y comprobar que en B quedan 1.045 créditos disponibles de 1.100 tras recibir el canje y otorgar 55. Verificar que Organización no accede a estos datos.

6. Guardar la billetera con un usuario o correo ficticio y una contraseña de ensayo. Ingresar en otro navegador y cotejar los $375 y los movimientos. Probar el acceso con Google si se habilitó.

### Lista de apertura en el predio

- [ ] Confirmar dominio, HTTPS, SHA activo, servicios saludables, copia restaurable, responsable de guardia y conexión alternativa.
- [ ] En Organización, verificar nombres, puestos activos y promociones. Acordar el valor de **Aporte de prueba** antes de abrir. Arranca en 5% y se puede cambiar entre 0% y 10% sin turnos activos. En una instalación existente se conserva la tasa previa. Para el piloto, verificar el **5% íntegro** sobre lo pagado en dinero y, con el acceso Superadmin, revisar los [planes y cupos mensuales](membresias-feria.md) de los 15 puestos. Si los sellos cubren todo, el crédito nuevo es cero.
- [ ] Imprimir los 15 QR públicos desde Organización en el dominio definitivo. Probar cada uno desde datos móviles y cotejar el nombre del puesto. Descartar los que apunten a una IP de ensayo. Nunca exponer las tarjetas privadas de acceso.
- [ ] En cada caja recargar la web y tocar **Activar sonido**. Revisar el volumen, mantener la pestaña visible y verificar la fila si falla la señal. Ver [avisos de caja](../feria/PILOTO.md#avisos-de-caja).
- [ ] Mantener la leyenda de simulación. Ante una clave expuesta, pausar el puesto y escalar al operador. Antes de otorgar valor real falta resolver el cobro efectivo, la reversión, el tratamiento de datos, la recuperación y revocación de accesos y la liquidación económica.
