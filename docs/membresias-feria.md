# Membresías de la feria

El piloto simula el abono y la renovación de cada puesto. El cliente recibe **el 5% de lo que paga en dinero** en compras adheridas. Seven Cats cobra una tarifa fija por plan en la simulación. La aplicación no genera facturas, débitos ni transferencias.

## Qué ve el cliente

Al escanear el QR, el visitante elige cuántos sellos usar o pide un beneficio. La caja carga el precio y la persona revisa los importes en su celular. La aprobación confirma el canje y acredita el porcentaje sobre el dinero que efectivamente paga.

Un crédito equivale a $5. Cien créditos completan un sello de $500. Una compra de $6.000 suma $300 y otra de $4.000 suma $200. Juntas alcanzan para un sello, aunque se hayan hecho en puestos distintos. El servidor guarda el saldo en centavos y redondea una sola vez por compra. El crédito parcial y los sellos se conservan al cambiar el mes.

En **Beneficios de la feria**, el filtro **Con mis sellos** muestra lo que se puede pedir ahora. Los demás beneficios muestran el avance sobre la foto y el crédito faltante. Si el visitante elige una promoción, el puesto recibe el valor de los sellos que acepta. Un descuento adicional ofrecido por el puesto queda a su cargo.

## Cómo elegir un plan

Estos son los valores de prueba en pesos argentinos. La columna de ventas supone una devolución del 5% sobre la parte pagada en dinero. El redondeo de cada operación puede modificar levemente la capacidad efectiva.

| Plan | Ventas adheridas al mes | Créditos | Sellos equivalentes | Cupo | Tarifa de Seven Cats | Primer abono |
|---|---:|---:|---:|---:|---:|---:|
| Inicial | $100.000 | 1.000 | 10 | $5.000 | $5.000 | $10.000 |
| Feria | $300.000 | 3.000 | 30 | $15.000 | $6.000 | $21.000 |
| Activo | $900.000 | 9.000 | 90 | $45.000 | $9.000 | $54.000 |
| Crecimiento | $1.800.000 | 18.000 | 180 | $90.000 | $13.500 | $103.500 |
| Pro | $4.500.000 | 45.000 | 450 | $225.000 | $27.000 | $252.000 |
| Red | $9.000.000 | 90.000 | 900 | $450.000 | $49.500 | $499.500 |

Los 15 puestos comienzan con Inicial. La tarifa incluye una base de $4.500 más $0,50 por crédito de cupo. La tarifa bruta de la red con 15 planes Inicial es de $75.000 mensuales, antes de impuestos y costos. El cupo respalda crédito de los visitantes.

## Qué puede hacer cada rol

- **Organización** elige el mes y el puesto en **Membresías**. Puede descargar el CSV mensual y cambiar el plan vigente, incluso entre ediciones. Antes de abrir conviene comprobar la devolución del 5% en **Aporte de prueba**. Se conserva la tasa que ya tuviera una instalación existente.
- **Responsable** ve su cupo, reservas, canjes, historial y renovación en **Mi membresía**. Los clientes que repitieron son billeteras distintas con al menos dos operaciones confirmadas en ese puesto durante el mes. Si un invitado usa otro navegador sin guardar la cuenta, puede contar como otra billetera.
- **Caja** recibe el cupo disponible para validar la venta. Cuando una propuesta excede el cupo, se bloquea el envío y se indica cuánto crédito requiere. Organización puede ampliar el plan con el turno abierto.
- **Visitante** puede ver si el puesto agotó el cupo. Siempre puede pedir una promoción o pagar la compra entera con sellos si tiene saldo suficiente.

La propuesta reserva el crédito hasta la aprobación, el rechazo o el vencimiento del turno. El servidor vuelve a validar el saldo, el precio, la tasa y el cupo al aprobar. Un cambio de plan no puede dejar sin respaldo lo ya emitido o reservado. Los canjes recibidos reducen la renovación y no aumentan el cupo del mes en curso.

## Cierre mensual y ejemplo entre dos puestos

La edición de fin de semana y el mes se cierran por separado. La fecha de aprobación en Argentina determina el mes de cada operación. Las reservas pendientes no entran en el cierre. El plan se mantiene hasta que Organización lo cambia. El cambio se aplica al mes actual y los siguientes sin reescribir meses anteriores.

**Renovación estimada con el mismo plan = tarifa + crédito emitido − valor de sellos recibidos.** Se repone solo el cupo utilizado. Si el resultado es negativo, el panel muestra el saldo a favor del puesto.

| Operación | Dinero pagado | Crédito nuevo | Canje | Renovación Inicial |
|---|---:|---:|---:|---:|
| A vende por $12.000 | $12.000 | $600 | $0 | $5.600 |
| B vende por $6.000 y acepta un sello | $5.500 | $275 | $500 | $4.775 |

El visitante conserva $375. Entre ambos puestos hay $10.375 de renovación estimada, de los cuales $10.000 son tarifas de Seven Cats y $375 reponen el crédito pendiente. Si un puesto Inicial sólo recibe $7.000 en sellos, le quedan $2.000 a favor.

El CSV mensual separa importes a pagar y a favor. El piloto no ejecuta cobros ni compensa diferencias de dinero real entre planes o períodos. Antes de cobrar habría que acordar cómo liquidar un cambio de plan durante el mes, cómo pagar saldos a favor y cómo conciliar el respaldo del saldo anterior.

## Actualización de una feria en curso

La migración conserva saldos e historial. Las compras previas quedan fuera del cálculo de los planes. Las propuestas pendientes que descontaban una comisión se cancelan sin débito para pedir una nueva confirmación con los importes correctos. El historial mensual comienza en el mes de instalación e incluye meses sin actividad. La pausa de un puesto bloquea nuevas operaciones y mantiene el plan.
