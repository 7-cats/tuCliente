# Seguimiento de membresías y cobros

**Piloto de 15 puestos · 30 de diciembre de 2026**
[Probar la maqueta](cobros-membresias.html) · [Planes y rebalance actuales](membresias-feria.md) · [Accesos](usuarios-feria.md)

Cada comercio tiene **una cuenta corriente de membresía**, aunque use varias cajas o cambie de responsable. En la renovación ve cuánto necesita transferir, cómo se calculó y hasta cuándo puede pagar. Seven Cats puede saber qué se acreditó, qué falta, quién debe intervenir y qué se hizo por última vez.

## Cómo probarlo en la aplicación

Las cuentas se guardan en PostgreSQL en Docker y en la base local del piloto al ejecutar `npm run feria`. Las transferencias son de ensayo. Usá datos ficticios. Los avisos y las respuestas se leen dentro del portal. No hay conexión bancaria, envío de mensajes externos, débito automático ni facturación fiscal.

1. Con **Superadmin**, elegí el plan en **Reportes** y abrí **Cobros**. Cada puesto empieza en modo de prueba. Las operaciones anteriores al alta se conservan en el historial de la feria y en las billeteras, sin generar deuda, descuentos ni consumo del cupo contratado.
2. Elegí **Empezar el próximo mes** o **Activar cobranza**. Podés cancelar el inicio programado antes del día 1. El alta inmediata cobra el mes completo, sin prorrateo, y requiere terminar los turnos pendientes. La primera cuota vence el día 5 o el día del alta si es posterior. El programa queda en pausa para ese puesto hasta cubrir la primera cuota.
3. Desde otro dispositivo, con la cuenta de responsable, entrá en **Administración → Mi membresía**. Revisá cuota, vencimiento y referencia. Podés **Reclamar una diferencia** o **Informar pago**. Superadmin puede responder el reclamo o verificar el aviso. Ambos quedan en el historial. Ninguno acredita dinero.
4. En **Cobros → Registrar transferencia** cargá el movimiento de ensayo a mano o elegí **Completar desde un CSV de ensayo**. Verificá la referencia de la cuota, el identificador del movimiento, el importe y la fecha. Si hay dudas, dejalo en revisión. Hasta resolverla quedan bloqueados los nuevos ingresos de esa orden. Un pago de $4.000 sobre una cuota de $10.000 deja $6.000 por pagar.
5. Confirmá el resto con otra referencia. El comercio ve la constancia y la estimación del próximo mes. Los excedentes quedan a favor del comercio y se descuentan de las próximas cuotas. Una baja conserva el saldo hasta una nueva alta. En **Cobros** podés programar el próximo plan o la baja, registrar gestiones privadas, preparar recordatorios, exportar el CSV y revertir con motivo una transferencia del período abierto.

### Formato del extracto de ensayo

El archivo se lee en el navegador. Solo se envía el movimiento elegido al confirmar la acción. Copiá la referencia exacta de la cuota, usá una operación distinta para cada ingreso y expresá los importes en pesos sin separador de miles. La fecha tiene que estar entre la emisión y hoy. Si la referencia aparece varias veces, verificá cada ingreso y registralo individualmente.

```csv
referencia;operacion;importe;fecha
TC-202612-01;PRUEBA-001;4000,00;2026-12-02
```

### Ciclo y persistencia

- El día 1 a medianoche de Buenos Aires, el sistema descarta el cupo base sin usar, cancela los turnos pendientes del ciclo y aplica los canjes sin reutilizar y el saldo monetario anterior una sola vez. Conserva los sellos y el crédito de los visitantes.
- Las renovaciones vencen el día 5. Hasta entonces se cubre primero la tarifa de Seven Cats y se habilita el cupo respaldado. El día 4 queda un aviso en el portal si corresponde. El día 6 se pausan las operaciones con deuda pendiente. El responsable conserva acceso al portal. Si el mes termina impago, la deuda permanece abierta y se evita sumar cuotas nuevas hasta regularizar y reactivar.
- La API de Docker revisa los cambios al iniciar y cada minuto. Tanto la versión local como Docker actualizan también al consultar y operar. Los cierres de edición de la feria y el calendario de pagos son independientes.
- La ruta `/api/feria/cobros` verifica el rol en cada solicitud. Solo Superadmin administra toda la red. La cuenta responsable accede exclusivamente a su local. Caja, Organización y visitantes no reciben datos de cobro.
- Las tablas del esquema `piloto` son `feria_contratos`, `feria_cuotas`, `feria_cierres`, `feria_pagos`, `feria_pagos_eventos` y `feria_gestiones`. Los movimientos se confirman en una transacción con control de versión. La referencia bancaria es única en el extracto de ensayo y cada intento tiene una clave para reintentos. Las notas privadas quedan fuera de la vista del comercio. Las copias incluyen todas las tablas.

## Diseño de referencia y alcance futuro

Las secciones siguientes documentan el diseño original, incluidas las propuestas de integración con un proveedor y conciliación automática pendientes. La [maqueta independiente](cobros-membresias.html) usa datos inventados de enero de 2027 y se reinicia al recargar. Solo el portal de la aplicación guarda las gestiones.

### Recorrido por la maqueta en cinco minutos

| Elegí | Probá | Qué debería pasar |
|---|---|---|
| Tierra Roja | Abrí **Vista del comercio → Cómo pagar → Simular aviso de pago** | La cuota de $10.000 baja a $8.000 por los canjes. Ya pagó $4.000 y faltan $4.000. El aviso queda en revisión. |
| Seven Cats | Entrá en **Revisar pago → Simular transferencia** por $4.000 | Si coincide, el pendiente queda en cero. Aparece una constancia en ambas vistas. |
| Nudo Sur | Cambiá la fecha del 3 al 6 de enero | El compromiso de pago del día 5 requiere seguimiento. El local conserva el acceso para regularizar. |
| Lumbre | Verificá los $8.100 observados | Si se acreditan, quedan $1.400 de los $9.500 pendientes. |
| Monte Azul | Abrí el cálculo de diciembre | Aunque no emitió nada, el cupo del plan vence. Los $7.000 de canjes dejan $3.000 a pagar. |
| Café del Río | Consultá el plan anterior | Pasa de Inicial a Feria. A la cuota de $21.000 se le descuentan $2.000 de canjes. Solicita $19.000. |

## 1. Dos puertas de entrada

**Seven Cats → Cobros.** Una sección propia junto a Reportes y Feria. Al abrir muestra el período, las renovaciones cubiertas, los importes aplicados y pendientes, los movimientos en revisión y los saldos a favor. Al elegir un local se abre su ficha con el cálculo, vencimiento, transferencias, constancias, contactos y próxima gestión. La búsqueda admite referencia, número de puesto o nombre sin tildes. Una cola de trabajo muestra los casos a revisar hoy, ordenados por antigüedad y luego por importe.

**Responsable → Administración → Mi membresía.** Una vista privada del comercio, fuera de Caja. Arriba van el plan, el mes, el importe restante, el vencimiento y el siguiente paso. Debajo quedan el desglose, los movimientos y las constancias por mes. Si ya pagó, el llamado principal es **Ver constancia**. En el reporte de rendimiento se mantiene únicamente el nombre del plan y, si hay una gestión pendiente, un acceso discreto a la membresía.

| Perfil | Alcance propuesto |
|---|---|
| Superadmin | Consultar la red, programar planes, revisar discrepancias, registrar seguimientos y exportar. Cualquier ajuste necesita motivo y rastro de auditoría. |
| Responsable | Solo su comercio. Consultar el cálculo, copiar la referencia, informar un pago, reclamar una diferencia y descargar su constancia. |
| Caja | Solo si puede operar, qué crédito puede ofrecer y a quién derivar una incidencia. Sin deuda, tarifa ni motivo de suspensión. |
| Organización | Disponibilidad operativa de los puestos. Sin información de cobro. |
| Visitante | Antes de enviar el turno ve si el puesto admite operaciones. Mantiene su billetera y puede usarla en los demás puestos. |

En la maqueta el selector superior permite comparar vistas. En la aplicación el servidor determina el rol y el comercio en cada consulta, descarga y acción. Los comentarios de cobranza son internos. No incluir DNI ni compras individuales del visitante en estos reportes.

## 2. Cuándo nace un cobro

El primer mes se paga por adelantado. Después, la cuota mensual se reduce por los **canjes confirmados que el puesto no reutilizó**. El cupo incluido vence al cierre de cada mes. Los días de cobro son una hipótesis para discutir antes del piloto con dinero.

| Momento en Buenos Aires | Qué hace el sistema | Qué ve el responsable |
|---|---|---|
| Alta | Registra comercio, plan, inicio, titular y cuentas de origen autorizadas, contacto de pagos y aceptación. Genera una orden inicial. | Cuota mensual y cupo incluido. Puede ingresar de inmediato a Administración. Opera al cubrir el primer mes. |
| Durante el mes | Actualiza crédito otorgado y canjes confirmados. El cierre de cada fin de semana es independiente. | Estimación de renovación con fecha de actualización. No es un pedido de pago. |
| Tres días antes del cierre | Confirma el próximo plan y permite revisar diferencias. | Proyección que puede cambiar hasta el último movimiento. |
| Día 1 a las 00:00 | Cierra el período anterior por fecha de aprobación. Vence el cupo incluido sin usar, aplica una sola vez el descuento por canjes y abre el cupo del nuevo plan. | Importe definitivo, vencimiento el día 5 a las 23:59 y botón **Cómo pagar**, o constancia automática si quedó cubierto. |
| Días 1 a 5 | En renovaciones habilita solo el crédito ya respaldado. Si llega una parte, recalcula la cobertura y el pendiente. | Cuánto puede otorgar hoy y cuánto le falta para habilitar el cupo completo. |
| Día 6 | Si aún falta pagar, pausa nuevas operaciones del programa en ese puesto y abre una gestión. La venta normal del comercio es independiente. | Puede entrar, revisar, reclamar y pagar. El cartel y la caja informan la pausa antes de crear un nuevo turno. |
| Pago confirmado | Aplica lo recibido, cancela avisos obsoletos, emite constancia y reactiva si quedó cubierto y no hay otro bloqueo. | Saldo actualizado en todos sus dispositivos. Conserva la misma cuenta y el historial. |
| Cierre de un mes impago | Pasa a suspensión sin renovación automática. Revisar la deuda de la cuota contratada y los pagos confirmados, sin convertir el cupo no usado en un crédito a favor. | Estado de cuenta para regularizar o pedir la baja. No se acumulan meses nuevos de servicio suspendido. |

**Inicio a mitad de mes.** Para la primera versión, ofrecer empezar el próximo día 1 o confirmar explícitamente un primer mes corto con importe completo y fecha de renovación visibles. La feria puede operar como prueba gratuita identificada. No convertir movimientos históricos de prueba en obligaciones.

**Cambios y bajas.** Programar los cambios de plan para el próximo mes, mostrando el nuevo importe y permitiendo cancelarlos antes del corte. Al dar de baja, el cupo sin otorgar termina con el ciclo. Revisar por separado canjes sin reutilizar y pagos en exceso. Mantener los sellos del cliente. Ningún pago saliente automático en el piloto.

## 3. La cuota y los canjes

**La membresía habilita un cupo mensual.** El comercio utiliza primero los créditos incluidos en el plan. El cupo base sin otorgar vence con el mes, sin devolución ni arrastre. Los canjes recibidos aumentan la capacidad de otorgar crédito durante ese mes. Solo lo que el comercio emite por encima del cupo incluido consume esos canjes. El resto de los canjes descuenta la cuota siguiente.

El saldo de los visitantes es independiente. Cada crédito ya entregado, incluido el avance hacia el siguiente sello, se conserva en su billetera. Un crédito equivale a $5 y un sello a $500. Los ejemplos muestran importes en pesos. Usar centavos enteros en la implementación.

```text
cupo vencido          = máximo(0, cupo del mes − crédito otorgado)
canjes reutilizados   = máximo(0, crédito otorgado − cupo del mes)
descuento por canjes  = canjes confirmados − canjes reutilizados
neto siguiente        = cuota del próximo plan − descuento por canjes − saldo a favor anterior
orden de cobro        = máximo(0, neto siguiente)
saldo a favor nuevo   = máximo(0, −neto siguiente)
pendiente             = orden de cobro − pagos aplicados netos de reversiones
```

No incluir reservas pendientes. Si el crédito otorgado supera el cupo más los canjes confirmados, detener el cierre y revisar la inconsistencia. Un cambio de plan usa el cupo **del mes que termina** para calcular la reutilización y el precio **del mes que empieza** para cobrar. El piloto estima la renovación abierta con el plan vigente y reconstruye los cierres con el plan del mes siguiente.

| Puesto y plan Inicial en diciembre | Otorgó | Canjes | Cupo vencido | Reutilizó | Descuento | Cuota neta enero |
|---|---:|---:|---:|---:|---:|---:|
| Tierra Roja | $4.000 | $2.000 | $1.000 | $0 | $2.000 | **$8.000** |
| Hoja Viva | $6.000 | $2.000 | $0 | $1.000 | $1.000 | $9.000 |
| Candela | $7.000 | $2.000 | $0 | $2.000 | $0 | $10.000 |
| Papelito | $0 | $0 | $5.000 | $0 | $0 | $10.000 |
| Monte Azul | $0 | $7.000 | $5.000 | $0 | $7.000 | $3.000 |
| Café del Río, sube a Feria | $4.000 | $2.000 | $1.000 | $0 | $2.000 | $19.000 |

**Tierra Roja.** Tenía $5.000 incluidos, otorgó $4.000 y recibió $2.000 en canjes. Antes del cierre podía otorgar $3.000 más. Al cerrar, los $1.000 de base sin usar vencen y los $2.000 de canjes se descuentan de la cuota de enero. De los $8.000 resultantes transfirió $4.000. Le faltan $4.000. Con la cuota cubierta tiene un cupo base de $5.000 en enero. Si en enero no recibe canjes, febrero cuesta $10.000.

**Flor de Sur.** Recibió $12.000 en canjes y otorgó $3.500 de los $5.000 incluidos. Los $1.500 de cupo sin otorgar vencen. Los canjes cubren enero y quedan $2.000 a favor. Con el mismo plan y sin nuevos canjes, paga $8.000 en febrero y $10.000 en marzo.

**El excedente queda a favor del mismo comercio hasta agotarse.** Se aplica automáticamente a las próximas cuotas, incluso si cubre más de un mes. No aumenta el cupo de emisión, no modifica las billeteras ni se comparte con otros puestos. Cada cierre toma únicamente el saldo final del anterior. En el piloto se reconstruye la estimación al consultar los períodos. Para los cobros reales, registrar cada aplicación con su orden de origen y destino para evitar duplicados.

### Regla operativa durante la renovación

Para el ensayo de pagos parciales del día 1 al 5 se mantiene la hipótesis de cubrir primero la tarifa interna de Seven Cats. El cálculo solo afecta la disponibilidad provisoria durante esos días.

```text
cubierto hoy = descuentos aplicados a esta cuota + saldo monetario aplicado + pagos aplicados
base habilitada = mínimo(cupo nuevo, máximo(0, cubierto hoy − tarifa interna del nuevo plan))
disponible hoy = base habilitada + canjes del mes − otorgado del mes − reservas vigentes
```

Una renovación cubierta habilita el cupo base completo. Los canjes de enero aumentan el disponible de enero y, si no se reutilizan, descuentan la cuota de febrero. Nunca modificar la orden ya emitida por canjes del mes nuevo. Una transferencia de más se registra por separado como saldo monetario. Una obligación cubierta sin transferencia cuenta como renovación cubierta con cero ingreso bancario.

Antes de crear un turno y al aprobarlo, validar estado de la membresía, vigencia del puesto y cobertura. Reservar solo la parte positiva de lo que se otorgaría por encima del canje. Al cambiar el mes, cancelar propuestas anteriores que no llegaron a confirmarse y pedir nueva aprobación. Al suspender, cancelar las propuestas pendientes y liberar las reservas. Una aprobación que ya se confirmó conserva su resultado incluso si el celular reintenta. Una reversión que deja cobertura negativa bloquea nuevas emisiones y genera una incidencia por el faltante. No remover sellos confirmados de los clientes.

## 4. Verificación y seguimiento

Hay tres estados independientes. Una cuenta puede tener un pago parcial, estar vencida y tener otra transferencia en revisión al mismo tiempo.

| Objeto | Estados y salida |
|---|---|
| Membresía | En activación → activa o con cupo limitado → pausada por falta de pago → regularizada o baja. Mantener por separado las pausas de Organización. |
| Orden mensual | Estimada hasta el corte. Luego pendiente, parcial, cubierta con fondos previos o pagada. Vencida si tiene pendiente después del plazo. Una corrección puede reabrirla. |
| Transferencia | Avisada → pendiente de verificación → acreditada y aplicada, observada o descartada. Una reversión confirmada genera un movimiento inverso vinculado al original. |

### Qué cuenta como pago

1. Presentar al responsable el importe, titular de destino verificado, identificador de cobro y referencia del período. Priorizar un destino exclusivo por orden si el proveedor lo permite. Si hay un destino por comercio, exigir una referencia inequívoca antes de aplicar automáticamente.
2. **Ya transferí** crea una solicitud de revisión, con fecha y referencia. No modifica saldos. Un comprobante adjunto, una captura o un aviso de red tampoco confirman un pago.
3. El servidor recibe el aviso del proveedor, valida su autenticidad, guarda el evento y consulta el movimiento en origen. También consulta los movimientos faltantes si hubo una caída. Verifica ambiente, entidad, cuenta receptora, titular autorizado, moneda ARS, sentido, importe recibido, fecha, identificación única y estado final.
4. Si hay una única coincidencia válida, aplicar en transacción el menor importe entre lo recibido y lo pendiente. Una orden admite varias transferencias. Guardar el excedente como saldo libre separado. Si un pago cubre varios meses, exigir un desglose explícito. Una asignación ambigua, de otro titular o posterior a la baja queda en revisión sin cambiar el disponible.
5. Emitir una constancia del importe efectivamente aplicado y del pendiente. Cuando se cubre la orden, volver a verificar todos los demás bloqueos antes de reactivar. Conservar identificador, fecha, actor, origen de la confirmación y vínculo a la orden. La constancia operativa es distinta del comprobante fiscal.
6. Conciliar diariamente el extracto completo con los movimientos persistidos, incluidas acreditaciones sin orden y reversiones. Mostrar fecha de la última conciliación exitosa. Si el proveedor está caído, indicar **Verificación demorada** y ofrecer revisión con extracto. Evitar pedir una segunda transferencia a ciegas.

Un reintento de la misma operación bancaria devuelve el resultado anterior. Dos operaciones distintas por el mismo importe son dos ingresos. Una devolución o reversión corrige primero el saldo libre generado y luego las aplicaciones afectadas. Si el saldo ya se usó en otro mes, trazar sus aplicaciones, registrar la diferencia y abrir incidencia. No borrar registros ni debitar en silencio a otro puesto.

### Agenda de cobranza

| Disparador propuesto | Acción | Cuándo deja de insistir |
|---|---|---|
| Día 1 | Publicar la orden en el portal y, si está autorizado, avisar al contacto de pagos | Si quedó cubierta, mostrar solo la constancia |
| Día 4 | Recordar el importe restante y el vencimiento | Omitir si se cubrió, hay una revisión abierta o un contacto acordado vigente |
| Día 6 | Comunicar la pausa y la vía para regularizar. Crear tarea para Seven Cats | En revisión, mostrar el estado y derivar a verificación sin reclamar otro pago |
| Pago informado sin confirmar | Asignar a un operador y comprobar la acreditación. Propuesta de revisión a las 24 h | Resolver con evidencia o escalar. Informar un pago no prorroga el vencimiento |
| Compromiso de pago | Guardar resultado, responsable interno, próxima fecha y nota privada | Al cobrar, cerrar la gestión. Si pasa la fecha, incluir en **Revisar hoy** |
| Siete días de atraso | Revisar continuidad, diferencias y eventual baja con el comercio | Sin nuevos cargos de meses suspendidos ni recargos automáticos |

El portal es el primer canal. WhatsApp y correo quedan sujetos a la elección del contacto, al canal habilitado y a las reglas que se acuerden. Antes de emitir un aviso se vuelve a consultar la deuda. Una clave por orden, tipo de aviso y vencimiento evita repetirlo. Registrar en la ficha si quedó preparado, enviado, entregado o fallido. Preparar un texto no acredita envío.

## 5. Qué necesita controlar Seven Cats

**Ejemplo al abrir la maqueta.** Hay $213.000 a cubrir por transferencias, $160.000 aplicados y $53.000 pendientes. De los 15 puestos, 10 ya cubrieron su renovación. Los $8.100 en revisión están dentro del pendiente de Lumbre. Los $2.000 a favor de Flor de Sur provienen de canjes que superaron la cuota, nunca de cupo vencido. No se netean contra la deuda de otros puestos.

Separar en el reporte mensual los siguientes indicadores.

- **Cobranza.** Monto solicitado, aplicado y pendiente por vencimiento. Tasa de cobro en dinero y cantidad de renovaciones cubiertas, incluidas las que no requirieron transferencia. Antigüedad de pendientes por vencer, de 1 a 7 días, de 8 a 30 y más de 30. Registrar días hasta el pago y comercios con atrasos repetidos.
- **Seguimiento.** Movimientos sin identificar, avisos sin resolver, reversiones, tareas vencidas y próxima acción por comercio. Mostrar el importe observado sin sumarlo dos veces al pendiente.
- **Servicio.** Tarifa del plan por separado de los fondos para crédito, transferencias y costos del proveedor. La recaudación bruta del banco no indica cuánto ganó Seven Cats.
- **Cobertura.** Conciliar saldos de billeteras, pagos, importes pendientes de asignar, canjes sin reutilizar y saldos monetarios a favor. El cupo mensual sin emitir es una capacidad del plan que vence. No registrarlo como dinero a favor del comercio ni como saldo de clientes. Conservar las diferencias abiertas con una explicación por cada ajuste.

## 6. Guía para implementar

El piloto [calcula estimaciones](../feria/membresias.mjs) y tiene un [ensayo de conciliación](../server/conciliacion.mjs) separado. `monthly.rows[].paid` mide ventas pagadas por visitantes. `due` es el neto firmado de la renovación simulada. `carryIn` y `carryOut` separan el saldo anterior del que queda para futuras cuotas. Ninguno acredita cobros. Reutilizar los controles de [transferencias](conciliacion-transferencias.md) y el principio de [respaldo individual](politica-garantias.md). El modelo antiguo de [liquidaciones](../server/liquidaciones.mjs) liquida una comisión por compra. La membresía requiere una orden propia incluso si el mes activo no tuvo ventas.

### Registros mínimos en PostgreSQL

| Registro propuesto | Invariante |
|---|---|
| Contrato y versiones del plan | Comercio estable, fechas, tarifa, cupo, estado y contacto de pagos. No depender del usuario de caja. |
| Cierre y orden mensual | Una por comercio, período y concepto. Referencia única, fecha límite, desglose congelado y versión de cálculo. Separar período de actividad y de renovación. |
| Movimientos externos | Identidad única por proveedor, ambiente, cuenta e ID de operación. Guardar por separado fecha de acreditación, recepción y verificación. |
| Aplicaciones y movimientos de saldo | Cada aplicación enlaza ingreso y orden, con centavos y fecha. Los importes libres y aplicados no pueden superar el confirmado. Correcciones por contramovimientos. |
| Casos y gestiones | Motivo, orden, responsable, vencimiento de la tarea, resolución y próxima acción. Separar texto privado de mensajes visibles. |
| Auditoría y cola de avisos | Actor, fecha, clave de idempotencia, estado anterior y posterior, motivo, entrega y reintentos. No guardar credenciales ni incluir datos bancarios completos en logs o CSV. |

**Integración.** Crear rutas independientes de la edición de feria para consultar la cuenta propia, ver la cartera de la red, informar pagos y resolver gestiones. Comprobar permisos en servidor. En [la API](../server/api.mjs), deshabilitar el puesto entero impide iniciar sesión. La mora necesita un estado de membresía propio que [la operativa](../feria/backend.mjs) verifique al iniciar, proponer y confirmar un turno, incluso en un canje puro. El cierre del domingo no puede bloquear el pago del lunes.

**Consistencia.** Bloquear la cuenta del comercio y la orden en un orden fijo. Registrar aplicación, coberturas, cambio de estado, auditoría y evento de notificación en la misma transacción. Controlar versión antes de aceptar una corrección. Si se pierde la conexión tras confirmar, consultar el ID del intento antes de repetirlo. Al volver de una interrupción mostrar el estado persistido. No sobrescribir una orden modificada por otro operador.

**Interfaz.** En pantalla amplia se comparan filas y ficha. En celular abrir primero el listado y luego el detalle con regreso al filtro. Dar nombres y foco de teclado a los controles, acompañar cada color con texto, avisar los cambios de saldo y mantener legibles los importes con zoom. Diferenciar «No hay pagos registrados», «Sin resultados para el filtro» y «No se pudo actualizar». Ante información desactualizada, mostrar la fecha y deshabilitar acciones de imputación hasta reconectar.

### Entregas y condiciones de aceptación

1. **Primera entrega de producto.** Cuenta corriente de prueba, órdenes mensuales, seguimiento, historial, filtros y constancias. Conciliación contra extracto de prueba importado, con coincidencia única y revisión supervisada. Sin modificar manualmente un indicador de pagado. Usar un mes y un entorno de arranque explícitos, con cobertura inicial verificada por puesto.
2. **Automatización.** Proveedor en ambiente de prueba, notificaciones verificadas, consulta de movimientos, conciliación diaria, avisos y gestión de incidencias. Probar eventos duplicados, tardíos y fuera de orden, dos operadores simultáneos, caída durante la aplicación, titular distinto, excedente gastado, reversión, baja y restauración de copia.
3. **Antes de habilitar dinero.** Producto y Seven Cats definen vencimiento, alta corta, prioridad de tarifa, trato de la mora, pagos en exceso y tratamiento del saldo a la baja. Operaciones define responsables y tiempos de revisión. Integración valida destino y titularidad con el proveedor elegido. Asesoría contable y legal revisa contrato, custodia, reintegros, facturación e impuestos. Habilitar solo después de conciliar saldos iniciales y ensayar el cierre completo sin diferencias.

**Verificado en la maqueta.** Se probaron en Chrome ambas vistas, cambios de fecha, búsqueda, filtro, seguimiento interno, aviso del local, pago parcial con centavos, confirmación repetida, excedente, rechazo, reversión, recuperación y CSV. Se revisó el ancho de 320 a 1360 píxeles. La maqueta muestra un ciclo con desglose del anterior. En la aplicación ya se probaron las gestiones, la persistencia, los permisos y las reglas de caja. La conciliación bancaria automática sigue pendiente. No hubo estudio con comerciantes reales.
