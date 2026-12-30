# Verificación local de la entrega

## Cobros de membresías · 30 de diciembre de 2026

- En Chrome, `python -B feria/cobros.test.py` verifica inicio programado y cancelación, activación, reclamo y respuesta, aviso del responsable, transferencia por CSV de ensayo, saldo parcial, segundo pago, habilitación del puesto y descarga de constancia. Comprueba permisos de Caja y Organización y separación entre dos responsables.
- `node --test server/tests/cobros-feria.test.mjs` reproduce los cortes de Buenos Aires, el ejemplo de Tierra Roja, las pausas sin pérdida de sellos, el cambio de plan y la baja. También cubre centavos, pagos simultáneos, reintentos, revisión, reversión, saldo a favor, recuperación en disco y meses sin acumular nuevas cuotas en mora.
- La prueba HTTPS de `deploy/ci/ensayo.sh` registra un cobro de $10.000 en PostgreSQL 17, repite la solicitud y comprueba que se aplicó una sola vez. Se verificaron la restauración en otra base y la persistencia tras reiniciar la API. El ensayo de carga separado completó 270 operaciones con 135 canjes. Todos los importes son ficticios.

## Cuota mensual y vencimiento del cupo · 30 de diciembre de 2026

El [cálculo vigente](membresias-feria.md) reemplaza las estimaciones anteriores por reposición. Se probó que un plan de $10.000 con $5.000 de cupo y $2.000 en canjes renueva por $8.000, $9.000 o $10.000 si otorgó $4.000, $6.000 o $7.000 respectivamente. El cupo base sin usar vence. El cliente conserva sus sellos y su crédito parcial. Los descuentos y el cupo vencido se distinguen en la liquidación de Superadmin y su CSV. El piloto sigue sin cobrar dinero.

## Ingreso por usuario y contraseña · 30 de diciembre de 2026

- Pasaron 22 pruebas de interfaz y dominio, 87 de servidor, 18 del modelo y el catálogo de la feria, 10 del despliegue automático y 16 de las herramientas de acceso en Linux. También pasaron el chequeo de tipos y la compilación.
- En Chrome se verificaron Superadmin, Organización, Responsable y Caja en pantallas de 320, 390 y 1152 píxeles. La tarjeta permite crear la contraseña. Una vez guardada, el código ya no permite entrar. El ingreso por usuario conserva el rol y el puesto. Se probó la continuidad tras reiniciar con PGlite en disco.
- Una cuenta de prueba con el esquema anterior conservó su contraseña, correo e identidad de Google al agregar un usuario. El invitado convertido en cliente recuperó su saldo y movimientos desde otro navegador. Se probaron alias ocupados, contraseña actual incorrecta, revocación de sesiones y denegación de cuentas deshabilitadas. Google se probó con una identidad simulada.
- En Docker con PostgreSQL 17 y HTTPS, se activó Superadmin y se volvió a ingresar por usuario. La compra y el canje cruzado conservaron sus importes. Se verificaron la copia y la restauración en una base independiente. Las 270 operaciones del ensayo de carga incluyeron 135 canjes sin errores. No se modificaron accesos reales.

Para repetir las pruebas de ingreso ejecutá `node --test server/tests/usuarios-feria.test.mjs` y `python -B feria/acceso.test.py` con Chrome y Playwright. Consultá el [procedimiento de activación](usuarios-feria.md) antes de probar en una instalación existente.

## Paneles por rol y rebalance · 30 de diciembre de 2026

- Pasaron 22 pruebas de interfaz y dominio, 81 de servidor, 18 del modelo y el catálogo, 10 del despliegue automático y 13 de las herramientas de acceso en Linux. También pasaron el chequeo de tipos y la compilación del piloto.
- En Chrome, el responsable cambió de Caja a Administración y volvió al turno con el importe y el sonido conservados. El reporte mostró el nombre de una promoción efectivamente canjeada. El descuento directo aumentó el cupo sin sumar una promoción. Organización siguió operando la feria sin recibir la información financiera y solo Superadmin pudo administrar planes y descargar el CSV de toda la red.
- Con un plan de $5.000 de cupo se emitieron $5.000. Se recibió una promoción por cuatro sellos de otro puesto. Mientras el canje de $2.000 estaba pendiente ninguna otra venta pudo usarlo. Al confirmarlo se habilitaron $2.000 adicionales, incluso frente a un reintento de la misma aprobación. Se verificaron el tope de $7.000, la renovación y el reinicio del mes sin duplicar el reintegro.
- Se probó el acceso interno separado de los 31 accesos operativos, la continuidad de las credenciales anteriores y la recuperación del alta interrumpida. El ensayo local de Docker con HTTPS, PostgreSQL 17 y restauración completó 270 operaciones y 135 canjes sin errores en 15 puestos. Para una instalación existente se requiere el [alta de Superadmin](superadmin-feria.md).

## Membresías y 5% íntegro · 30 de diciembre de 2026

La economía actual del piloto está en [Membresías de la feria](membresias-feria.md). Las cifras de pruebas más antiguas corresponden al modelo de comisión por compra.

- Pasaron el chequeo de tipos, la compilación, 22 pruebas de interfaz y dominio, 77 de servidor, 15 del modelo y el catálogo y 17 de herramientas de despliegue. Se probaron el cierre a medianoche argentina, la reserva simultánea, la migración de una base previa, los permisos, los meses sin ventas y el caso de un puesto con saldo a favor.
- En Chrome, una compra de $28.000 dejó $1.400 de crédito. Después se canjeó un sello en otro puesto y se abonaron $500. El saldo final fue de un sello y $425. El responsable vio la renovación de su puesto y Organización descargó el CSV de los 15 puestos y cambió el plan del segundo.
- El ensayo aislado de Docker verificó la web, la API, HTTPS, PostgreSQL 17, copia, restauración y reinicio. La carga con 45 visitantes y 15 puestos completó 270 operaciones, incluidos 135 canjes, con cero errores y saldos conciliados. Otra prueba en PGlite, con 90 visitantes, completó 180 operaciones sin errores.
- Se comprobó la permanencia de la billetera al registrarse con correo y con una identidad simulada de Google. Para probar el proveedor real falta configurar el ID de cliente web autorizado.

## Cantidad elegida en el celular · 28 de diciembre de 2026

El piloto ahora ofrece una sola compra con descuento opcional. Pasaron 22 pruebas de interfaz y dominio, 52 de servidor y 9 del modelo. En Chrome se eligió un sello en el celular, se cambió a dos en el mismo turno, se bloqueó una compra de $900 frente a un descuento de $1.000 y se recuperó el turno al volver a abrir la pantalla. Al volver a un sello, caja mantuvo el importe cargado y el cliente pudo confirmar el detalle.

En la API se probaron cantidades inválidas, saldo insuficiente, intento de cambiar la cantidad desde caja, cambio concurrente con un pedido de confirmación, promoción fija, vencimiento y aprobación duplicada. En Docker se validaron el contrato por HTTPS, la recuperación del respaldo y el cambio de cantidad en PostgreSQL 17. El ensayo de 15 puestos con 45 visitantes completó 270 operaciones sin errores. Las pruebas con teléfonos físicos siguen pendientes.

## Crédito automático en caja · 28 de diciembre de 2026

Pasaron 22 pruebas de interfaz y dominio, 49 de servidor y 7 del modelo. En Chrome se comprobó que caja y responsable no tienen una casilla para decidir la acreditación. Para una compra de $1.000, al descontar un sello se ven $500 a cobrar y $22,50 de crédito con la tasa de ensayo. Con dos sellos, el importe y el crédito quedan en cero. El servidor ignora el antiguo indicador de acumulación y espera la aprobación del visitante antes de modificar el saldo.

## Elección por QR y aviso de caja · 28 de diciembre de 2026

Se verificó la nueva pantalla de entrada en Chrome con datos ficticios. Abrir el QR o consultar el saldo dejó vacía la fila. Tras la elección se compararon ambas pantallas, un turno de compra y otro de descuento. La prueba instrumentó la creación de las dos notas del timbre en Web Audio y comprobó que los sondeos posteriores no volvieran a generarlas. La caja silenciada recibió el aviso visual. También se probaron el reingreso, dos clientes en fila, una promoción rechazada, la cancelación y la compatibilidad de los turnos anteriores.

Pasaron 22 pruebas de interfaz y dominio, 48 de servidor y 6 del modelo de feria. En el ensayo local Docker por HTTPS se verificó que la opción llegara al puesto correcto, se validó la restauración y se reinició la API. La prueba corta con PostgreSQL, 15 cajas y 45 visitantes completó 270 operaciones en 22,24 segundos, con 2.427 solicitudes y cero errores. Falta probar el volumen del aviso, la vibración y la conectividad en teléfonos físicos.

## Ensayo de infraestructura anterior

El 27 de diciembre de 2026 se probó la aplicación en una PC de desarrollo con Docker Desktop, contenedores Linux, Docker Engine 27.4, Compose 2.31, Node 22 en la imagen y PostgreSQL 17. Los resultados de carga sirven para comparar ensayos. No garantizan el rendimiento en el predio ni en el host ARM64.

## Qué se comprobó

- 22 pruebas de la interfaz y dominio, 46 de servidor y 6 de reglas de la feria. TypeScript, build web de la feria y recorrido con Chrome automatizado correctos.
- Web Nginx, API sin privilegios de administrador, PostgreSQL y servicio de copias saludables. La API no tiene montado el secreto del superusuario.
- HTTPS en `feria.test` con CA interna temporal. Se verificó el certificado, el rechazo de un origen distinto, las cookies Secure y HttpOnly y que los archivos privados no estén servidos. Las tarjetas de administración y de puestos se generaron para la prueba.
- Un invitado compró por $12.000 en A y usó un sello en una compra de $6.000 en B. Se rechazó una confirmación duplicada. Saldo final $287,50, neto a pagar en A $600, neto a cobrar en B $225 y comisión bruta $87,50.
- Se tomó una copia con los movimientos, se restauró en una base diferente y se comparó el informe de control con la misma instantánea. Después de reiniciar la API siguieron registradas las dos operaciones. Se comprobó por separado que el procedimiento rechaza una copia dañada y un destino existente.
- Se validaron la configuración de Compose con proxy externo y con Caddy, la sintaxis de Bash y el workflow de feria con actionlint. El ensayo local de `deploy/ci/ensayo.sh` terminó con código cero y eliminó su entorno efímero.

## Carga de la API sobre PostgreSQL 17

| Medida | Serie 1 | Serie 2 |
|---|---:|---:|
| Cajas | 15 | 15 |
| Visitantes simultáneos | 45 | 90 |
| Tiempo medido | 72,54 s | 153,98 s |
| Solicitudes | 7.165 | 18.393 |
| Promedio por segundo | 98,77 | 119,45 |
| Latencia p50 | 44 ms | 66 ms |
| Latencia p95 | 152 ms | 239 ms |
| Latencia p99 | 249 ms | 401 ms |
| Operaciones confirmadas | 810 | 1.620 |
| Canjes entre puestos | 405 | 810 |
| Errores | 0 | 0 |
| Saldos y cierre | Verificados | Verificados |

La segunda serie incluye 810 canjes dentro de las 1.620 operaciones. Las solicitudes incluyen el sondeo de pantallas activas. Se usaron cuentas y bases temporales, sin tráfico contra la aplicación pública. La prueba de carga usa la API de Node en el mismo entorno de prueba que PostgreSQL y no atraviesa el proxy HTTPS.

## Qué debe confirmar el responsable

No se ejecutó el workflow en GitHub ni se desplegó en el host real. Quedan pendientes las comprobaciones de DNS, certificados públicos, permisos del runner y systemd, capacidad en ARM64, restauración desde una réplica fuera del servidor y uso en celulares físicos con la señal de la feria. Ver la [guía del operador](despliegue-feria.md).
