# Cómo identificar al comercio que pagó

**Propuesta para tuCliente · 12 de diciembre de 2026.** La unidad a saldar es la deuda de un comercio en un mes cerrado. A cada deuda positiva se le asigna un destino de cobro exclusivo. El comercio transfiere el saldo desde una cuenta de su titularidad. En cuanto el proveedor confirma el movimiento y los datos coinciden, el sistema pasa la deuda a **Pagada**. El comercio puede ver la constancia desde su portal.

La prueba usa un proveedor ficticio. La integración bancaria, la asignación de CVU reales y los avisos en el portal quedan para una etapa posterior.

## Resultado de noviembre

Luz empieza con saldo cero. Pide sumar en los tres tickets del 30 de noviembre. El piloto aporta crédito únicamente sobre la parte pagada en dinero y registra los importes en centavos. El cierre se emite el 1 de diciembre con hora de Buenos Aires.

| Ticket | Dinero pagado | Sellos usados | Aporte del local | Comisión incluida | Crédito generado | Billetera después |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Bruma 101 | $10.000 | 0 | $500 | $50 | $450 | $450 |
| Bruma 102 | $40.000 | 0 | $2.000 | $200 | $1.800 | $2.250 |
| Ombú 501 | $10.000 | 4 | $500 | $50 | $450 | $700 |
| **Total** | **$60.000** | **4** | **$3.000** | **$300** | **$2.700** | **$700** |

La caja de Ombú pide cuatro sellos por DNI. Luz aprueba el descuento de $2.000 en su billetera. El saldo baja a $250 y sube a $700 al sumar por los $10.000 restantes del ticket de $12.000. Termina con un sello completo y $200 de avance.

| Liquidación | Cómo se obtiene | Transferencia |
| --- | --- | --- |
| Café Bruma | 5% de $50.000 | Envía $2.500 a la recaudadora |
| Librería Ombú | $2.000 de canjes menos $500 de aporte | Recibe $1.500 de la recaudadora |
| Seven Cats | 10% de los aportes de $3.000 | Comisión bruta de $300 incluida en el neto |
| Fondo de billeteras | $2.700 generados menos $2.000 usados | Quedan $700 reservados |

El piloto considera el IVA incluido en la comisión según la hipótesis del producto. El importe de $300 es bruto, antes de descontar impuestos, costos bancarios y gastos. Cobrar un 10% de la transferencia entrante daría $250 y omitiría los $50 de Ombú.

**Control de caja**. Entran $2.500, salen $1.500 y quedan $1.000. La reserva cubre los $700 de la billetera. Los $300 restantes corresponden a Seven Cats. La diferencia final es $0. Mientras solo pagó Bruma, el piloto muestra $250 de comisión conciliada y $2.250 de terceros. De ese último monto, $50 corresponden a la comisión de Ombú que se separa al conciliar su pago.

## Recorrido propuesto

| Momento | Portal de Bruma | Administración de Seven Cats |
| --- | --- | --- |
| Cierre emitido | «Debés transferir $2.500», vencimiento, titular receptor, copiar CVU y detalle de compras | Bruma pendiente de cobro, Ombú pendiente de pago |
| Aviso recibido | «Verificando la transferencia» cuando ya se identificó la orden por consulta confiable | Hora del aviso y próxima comprobación |
| Acreditación confirmada | «Pagaste $2.500», fecha, referencia y constancia | Estado pagado con ID del proveedor, origen automático y saldo cero |
| Diferencia | «Estamos revisando el pago», monto observado y canal de ayuda | Incidencia, motivo, importe recibido, importe exigido y responsable asignado |
| Egreso confirmado | Ombú ve «Recibiste $1.500» en su propio portal | Orden de salida confirmada y control de fondos |

Los locales solo ven su propia liquidación. El panel administrativo filtra por mes, comercio, estado, antigüedad y referencia. Una orden impaga después del vencimiento queda vencida. El plazo y el tratamiento de la mora son decisiones comerciales pendientes.

## Cobro automático

El [diseño de respaldo por comercio](politica-garantias.md) cubre mora, devoluciones e ingresos tardíos después de reclamar la garantía. El [simulador de cupos](garantias.html) permite comparar las dos modalidades de financiación.

1. **Crear la orden.** Congelar la liquidación por comercio y período. Un neto positivo genera una orden de cobro, uno negativo una orden de pago y cero queda saldado sin transferencia. Guardar el CUIT autorizado del comercio y el titular receptor en la orden. Un cambio de ficha posterior no altera una deuda ya emitida.
2. **Asignar el destino.** Evaluar [Agente de cobros de BIND PSP](https://psp.bind.com.ar/developers/apis/transfer-crearcvu). El proveedor permite crear CVU identificados por un `client_id` único, con titularidad de la entidad recaudadora. Proponemos uno por comercio y mes deudor, sin reutilizarlo. Antes de mostrarlo, verificar su titular y persistir la asignación. Ante un alta incierta, recuperar el destino original antes de pedir otro. Si la cantidad de CVU resulta inviable, buscar un proveedor con órdenes individualizadas. Una referencia escrita a mano o el importe aislado no distinguen comercios con deudas iguales.
3. **Recibir el aviso.** El [evento de transferencia entrante](https://psp.bind.com.ar/developers/apis/transfer-webhookentrantecvu) aporta dos identificadores. El `id` del mensaje deduplica avisos y `data.id` identifica la transferencia. Guardar el aviso y la tarea de consulta en una transacción antes de contestar HTTP 200. Según la [documentación de seguridad](https://psp.bind.com.ar/developers/general), conviene contratar mTLS para los avisos, limitar los orígenes y separar ambientes. El aviso solo dispara la consulta. Una captura de pantalla tampoco confirma un pago.
4. **Consultar al proveedor.** Un proceso del servidor usa credenciales protegidas y la [consulta de transferencias](https://psp.bind.com.ar/developers/apis/transfer-consultartransferencias) por `transferenceId` y tipo entrante. Exigir un resultado inequívoco para la entidad y el ambiente configurados. Verificar el ID bancario, la acreditación definitiva, la cuenta recaudadora, el destino, ambos titulares, el sentido, ARS, los centavos exactos y una fecha válida posterior o igual al alta. Validar en el ambiente de pruebas cómo representa el proveedor el estado definitivo de la consulta. La guía de eventos y la de consulta usan descripciones distintas. Un estado desconocido nunca aprueba un cobro.
5. **Aplicar una vez.** En una sola transacción bloquear la orden, volver a leer el neto del cierre, comprobar el saldo y registrar movimiento, imputación, auditoría y notificación. Usar claves únicas para proveedor, ambiente, cuenta y operación, para la asignación del CVU y para la imputación final de la orden. El prototipo trabaja con un único proveedor, una cuenta y un ambiente. Una repetición devuelve el resultado previo sin modificar el saldo.
6. **Recuperar avisos perdidos.** Como punto de partida, consultar cada 15 minutos las páginas de ingresos con una ventana solapada y conservar un cursor solo tras guardar todos los resultados. Reintentar los fallos transitorios con espera creciente. Cada día cruzar el extracto completo con lo conciliado y lo recibido sin asignar. Ante un comprobante sin movimiento, usar el ID Coelsa para [investigar la transferencia](https://psp.bind.com.ar/developers/apis/transfer-conciliartransferencia) y volver a consultar. Si falta confirmación, conservar la deuda pendiente.

### Excepciones y protección del fondo

| Situación | Decisión |
| --- | --- |
| Dos comercios deben $2.500 | Se identifica la orden por destino y se verifica el CUIT del origen. |
| Bruma envía $2.400 o $2.600 | Registrar el dinero recibido por separado, dejar la deuda en revisión y mostrar los $100 faltantes o excedentes. El prototipo solo liquida automáticamente el importe exacto. |
| CUIT distinto, CVU no asignado o pago a una orden vieja | Registrar el movimiento sin imputar y pedir revisión. No trasladarlo al mes siguiente por similitud de importe. |
| Reintento de la misma operación | Mantener un único asiento. Un segundo ingreso real con ID diferente se investiga como posible pago doble. |
| Reversión después de acreditar | Alertar, bloquear salidas comprometidas y abrir un ajuste vinculado a la operación original. Conservar el cierre histórico. |
| El comercio deudor no paga | Mostrar el faltante y frenar egresos sin respaldo. Para prometer pago a fecha fija hace falta definir una garantía o un fondo de cobertura independiente. |

En producción, separar el saldo bancario, el dinero pendiente de identificar, los fondos de billeteras, los pagos a locales y las comisiones. Requerir doble aprobación y motivo para imputaciones excepcionales, con evidencia bancaria consultada. Deshabilitar la ruta de conciliación manual simulada en el entorno real. Restringir acceso a datos bancarios, enmascararlos en pantalla y conservar los registros de acuerdo con el plazo definido para la operatoria.

**Pago a Ombú.** El proceso de pago es independiente del de cobro. Verificar la cuenta beneficiaria y la disponibilidad de fondos, apartar el respaldo de billeteras y las sumas en revisión y reservar el egreso antes de enviarlo. [BIND documenta un identificador de salida](https://psp.bind.com.ar/developers/apis/transfer-transferir) que permite repetir una consulta sin crear otra transferencia al reutilizar `origin_id`. Mantenerlo estable y marcar pagado solo tras confirmar la salida. Un estado incierto requiere seguimiento. Nunca lanzar otra orden con un ID nuevo por un mero vencimiento de espera.

## Alcance del código

- [Ensayo reproducible](../scripts/ensayo-cierre.mjs). Activa la API del piloto en memoria, usa cuatro sesiones y un reloj de prueba, ejecuta la compra y el canje, cierra el mes y verifica la conciliación. No accede a la base de la demo.
- [Validador](../server/conciliacion.mjs). Guarda asignaciones de prueba, consulta un adaptador simulado y aplica las coincidencias exactas en el mismo registro que alimenta los extractos. Detecta cambios de una operación ya aplicada y genera una alerta. No ejecuta ajustes, pagos, bloqueos bancarios ni reintentos externos.
- [Pruebas](../server/tests/conciliacion.test.mjs). Incluyen dos deudores de igual monto, duplicados, datos divergentes, un fallo del proveedor y reversión. PGlite serializa las transacciones en memoria. Falta repetir los casos concurrentes con conexiones independientes a PostgreSQL.

Para repetir con Node 22 o posterior y dependencias instaladas, usar `npm run ensayo:cierre`. Para generar un informe local, usar `npm run ensayo:cierre -- informe.html` con un nombre de archivo nuevo. Las variantes del validador son escenarios de prueba separados del flujo de caja principal. El pago a Ombú se registra mediante el mecanismo simulado del piloto.

**Antes de operar con dinero real**, confirmar por escrito con el proveedor la titularidad y el tratamiento de fondos de terceros, el alcance contractual, los cupos y costos de CVU, las comisiones de ingreso y egreso y los mecanismos de reversión. Acordar luego el modelo contable y de cobertura, y homologar el adaptador, los avisos, la recuperación por extracto y el control de egresos en el entorno de prueba del proveedor. La documentación técnica pública por sí sola no acredita esa habilitación.
