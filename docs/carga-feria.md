# Ensayo de carga de la feria

Desde la raíz del repo, con Node 22 y las dependencias de `npm ci`, corré una ronda con PGlite en memoria.

```sh
npm run test:carga
```

El script abre una instancia nueva de la API en un puerto aleatorio de `127.0.0.1`. Usa cuentas generadas para esa ejecución, saldos vacíos y cookies independientes. No admite una URL de destino HTTP. Ignora la configuración de la base del piloto y no abre el directorio de datos locales.

## Ensayo con PostgreSQL

Usá PostgreSQL 17 en un entorno de prueba aislado. Prepará una base nueva para cada corrida y un usuario con permiso de crear el esquema. Definí `FERIA_TEST_DATABASE_URL` como secreto de esa sesión, con el formato `postgresql://<usuario>:<clave>@db-test:5432/feria_test_carga`. Evitá guardar la clave en el historial de comandos, el repositorio y el reporte.

```sh
npm run test:carga -- --postgres
```

La herramienta exige el prefijo `feria_test_`, credenciales explícitas y host local (`127.0.0.1`, `localhost`, `[::1]`) o uno de los nombres internos de prueba `db-test` o `pg-test`. Rechaza parámetros en la URL y comprueba el nombre efectivo, la ausencia de tablas de usuario y la ausencia del esquema `piloto` antes de instalar. Los datos sintéticos permanecen en la base de prueba para su revisión. Descartá ese entorno al terminar. Una segunda corrida sobre la misma base falla para preservar los datos.

Para una prueba sostenida de al menos 15 minutos con 90 visitantes y un umbral de ejemplo de 2 segundos en el percentil 95, ejecutá esta variante sobre otra base vacía.

```sh
npm run --silent test:carga -- --postgres --visitantes 90 --segundos 900 --pausa-ms 6000 --p95-ms 2000 > carga.json
```

| Opción | Valor inicial | Efecto |
| --- | ---: | --- |
| `--visitantes` | 45 | De 15 a 300, múltiplos de 15. Siempre hay 15 cajas y una sesión de organización. |
| `--segundos` | 0 | Mínimo de actividad, hasta 3600 segundos. Siempre se completa la última ronda. Cero ejecuta una ronda. |
| `--pausa-ms` | 1000 | Pausa por operación entre la llegada, el pedido y la aprobación. Rango de 0 a 30000 ms. |
| `--p95-ms` | 0 | Umbral opcional de latencia global entre 1 y 9000 ms. Cero lo desactiva. |

## Qué valida

El ensayo usa Superadmin para asignar el plan Red a los 15 puestos. Cada grupo de 15 visitantes genera por puesto $875 de crédito y $500 en canjes por ronda. El consumo neto del cupo es $375 por grupo. Las compras y los canjes van en dos tandas. El servidor puede rechazar una emisión que exceda el disponible antes de que se confirme la tanda de canjes.

En cada ronda se atienden grupos de 15 visitantes en paralelo, uno por caja. Todos los visitantes y las cajas consultan su estado cada 1,8 s mientras están libres. Organización lo hace cada 4,5 s. El sondeo salta el intervalo si la sesión sigue ocupada. El total de solicitudes depende de la duración de la prueba.

1. Cada visitante recibe un turno, solicita una compra de $12.000 y confirma $600 de crédito.
2. En otro puesto usa un sello de $500 sobre una compra de $6.000. Paga $5.500 y suma $275. La caja consulta el recibo confirmado.
3. Se esperan $375 de saldo adicional y cero comisión por compra por visitante y ronda. El ensayo compara el saldo y el historial de cada visitante con los importes esperados, comprueba los netos por puesto y contrasta el cierre con el libro de movimientos.

El JSON incluye cantidad de solicitudes, solicitudes por segundo y latencias p50, p95, p99 y máxima en milisegundos, en total y por tipo. Incluye el ingreso de los participantes y las consultas finales. Los montos de cierre están en centavos. `errores` cuenta fallas de solicitudes. `verificado` indica si terminó el cotejo contable. Exigí también código de salida cero. Un fallo HTTP, un tiempo de espera superior a 9 segundos por solicitud, una inconsistencia o superar el umbral configurado interrumpen la validación con salida distinta de cero.

La prueba mide la API y la base con clientes sintéticos en el mismo equipo. Antes de abrir la feria, verificá en el predio el acceso HTTPS, la señal de celulares, el tiempo desde el escaneo hasta la confirmación y la recuperación tras perder la conexión.
