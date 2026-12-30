# Membresías de la feria

Para activar una cuenta y registrar pagos de ensayo, consultá [Cobros y cuenta corriente](cobros-membresias.md).

El piloto simula el abono y la renovación de cada puesto. El cliente recibe **el 5% de lo que paga en dinero** en compras adheridas. Seven Cats cobra una tarifa fija por plan en la simulación. La aplicación no genera facturas, débitos ni transferencias.

## Qué ve el cliente

Al escanear el QR, el visitante elige cuántos sellos usar o pide un beneficio. La caja carga el precio y la persona revisa los importes en su celular. La aprobación confirma el canje y acredita el porcentaje sobre el dinero que efectivamente paga.

Un crédito equivale a $5. Cien créditos completan un sello de $500. Una compra de $6.000 suma $300 y otra de $4.000 suma $200. Juntas alcanzan para un sello, aunque se hayan hecho en puestos distintos. El servidor guarda el saldo en centavos y redondea una sola vez por compra. El crédito parcial y los sellos se conservan al cambiar el mes.

En **Beneficios de la feria**, el filtro **Con mis sellos** muestra lo que se puede pedir ahora. Los demás beneficios muestran el avance sobre la foto y el crédito faltante. Si el visitante elige una promoción, el puesto recibe el valor de los sellos que acepta. Un descuento adicional ofrecido por el puesto queda a su cargo.

## Cómo elegir un plan

Estos son los valores de prueba en pesos argentinos. La columna de ventas supone una devolución del 5% sobre la parte pagada en dinero y muestra el cupo inicial, antes de los canjes recibidos. El redondeo de cada operación puede modificar levemente la capacidad efectiva.

| Plan | Ventas adheridas al mes | Créditos | Sellos equivalentes | Cupo | Tarifa de Seven Cats | Cuota mensual antes de descuentos |
|---|---:|---:|---:|---:|---:|---:|
| Inicial | $100.000 | 1.000 | 10 | $5.000 | $5.000 | $10.000 |
| Feria | $300.000 | 3.000 | 30 | $15.000 | $6.000 | $21.000 |
| Activo | $900.000 | 9.000 | 90 | $45.000 | $9.000 | $54.000 |
| Crecimiento | $1.800.000 | 18.000 | 180 | $90.000 | $13.500 | $103.500 |
| Pro | $4.500.000 | 45.000 | 450 | $225.000 | $27.000 | $252.000 |
| Red | $9.000.000 | 90.000 | 900 | $450.000 | $49.500 | $499.500 |

Los 15 puestos comienzan con Inicial. La tarifa incluye una base de $4.500 más $0,50 por crédito de cupo. La tarifa bruta de la red con 15 planes Inicial es de $75.000 mensuales, antes de impuestos y costos. Los 15 abonos suman $150.000 antes de descuentos. El cupo incluido es el límite de emisión de cada mes. El saldo que ya recibieron los visitantes se conserva al cambiar de mes.

## Qué puede hacer cada rol

- **Caja** atiende turnos, muestra el QR, carga importes y verifica resultados. Si una propuesta excede el cupo, se bloquea el envío antes de prometer crédito al visitante.
- **Responsable** entra en Caja. En **Administración** puede ver el reporte de su puesto, elegir otro mes y gestionar las promociones. El plan se identifica por nombre. En **Mi membresía** puede consultar las cuotas de su comercio, informar un pago, reclamar una diferencia y descargar la constancia. Puede volver a caja sin perder el importe que estaba escribiendo.
- **Organización** gestiona ediciones, puestos y carteles. Consulta cantidades de operaciones y visitas. Antes de abrir conviene comprobar la devolución del 5% en **Aporte de prueba**. Se conserva la tasa que ya tuviera una instalación existente.
- **Superadmin** usa el [acceso privado de Seven Cats](superadmin-feria.md). En **Reportes** puede comparar todos los puestos, elegir un mes, ver el detalle de cada comercio y descargar el CSV. En **Cobros** habilita la cuenta corriente por puesto, registra pagos y programa cambios de plan y bajas. En **Feria** también tiene acceso a las operaciones del evento.
- **Visitante** puede ver si el puesto agotó el cupo. Podrá canjear promociones o usar sellos en una compra con pago parcial si esos mismos sellos cubren el crédito a emitir.

### Qué se mide

Los créditos otorgados corresponden al 5% acreditado. Los consumidos incluyen promociones y descuentos directos. Cada promoción aprovechada cuenta una operación aprobada con el nombre y la cantidad vigentes al canjear. Un descuento directo no cuenta como promoción. Una promoción que se pausa después de un canje conserva el historial. Cada sello equivale a 100 créditos.

Los clientes que repitieron son billeteras distintas con al menos dos operaciones confirmadas en ese puesto durante el mes. Si un invitado usa otro navegador sin guardar la cuenta, puede contar como otra billetera.

## Rebalance automático

**Cupo disponible = cupo del plan + créditos consumidos en el puesto − créditos otorgados − reservas pendientes.** Cuenta cada canje confirmado en el mismo puesto y mes, sin importar dónde se originaron los sellos.

Un puesto con 5.000 créditos de base y 2.000 consumidos puede otorgar hasta 7.000 durante el mes. Si ya otorgó 5.000, quedan 2.000. Si el mes termina con 7.000 otorgados y 2.000 consumidos, todos los canjes se reutilizaron y se paga la cuota completa. Al empezar el mes siguiente vuelve a regir el cupo base. Los sellos y el crédito de los visitantes permanecen en sus billeteras.

En una compra mixta, los sellos del propio turno pueden cubrir el crédito de esa operación. Solo se reserva el excedente de lo otorgado sobre lo canjeado. La parte restante del canje se libera para otras ventas al confirmar. Un rechazo o un vencimiento libera la reserva sin generar cupo nuevo. El servidor revalida el saldo, el precio, la tasa y el cupo al aprobar. No se puede bajar a un plan que deje sin respaldo las emisiones y reservas netas.

## Cierre mensual y ejemplo entre dos puestos

La edición de fin de semana y el mes se cierran por separado. La fecha de aprobación en Argentina determina el mes de cada operación. Las reservas pendientes no entran en el cierre. El plan se mantiene hasta que Seven Cats lo cambia. El cambio se aplica al mes actual y los siguientes sin reescribir meses anteriores.

**La cuota mensual incluye un cupo que vence al cierre.** La parte sin otorgar no genera saldo a favor ni se suma al cupo del mes siguiente. El comercio usa primero el cupo del plan. Si otorga más, se considera que reutilizó canjes por esa diferencia.

**Neto de renovación = precio del plan siguiente − canjes confirmados sin reutilizar − saldo a favor anterior.** Si el neto es negativo se pagan $0 y el excedente queda a favor del mismo comercio. Se aplica automáticamente a las cuotas siguientes hasta agotarse. No amplía el cupo mensual. Al consultar un cierre, el reporte usa el plan del mes siguiente si ya empezó. Para el mes en curso estima la próxima cuota con el plan vigente.

Por ejemplo, Tierra Roja tiene el plan Inicial de $10.000, que incluye 1.000 créditos equivalentes a $5.000. Si otorga $4.000 y recibe $2.000 en canjes, al cierre vencen $1.000 de su cupo incluido. Se descuentan los $2.000 de canjes sin reutilizar. **Renueva por $8.000** y vuelve a tener 1.000 créditos de cupo base. Si hubiera otorgado $6.000, habría reutilizado $1.000 y pagaría $9.000.

| Operación | Dinero pagado | Crédito nuevo | Canje | Renovación Inicial |
|---|---:|---:|---:|---:|
| A vende por $12.000 | $12.000 | $600 | $0 | $10.000 |
| B vende por $6.000 y acepta un sello | $5.500 | $275 | $500 | $9.500 |

El visitante conserva $375. Entre ambos puestos la renovación estimada suma $19.500. Un comercio Inicial sin ventas, canjes ni saldo a favor renueva por $10.000. Si solo recibe $7.000 en sellos, paga $3.000. Si recibe $12.000 y no reutiliza ningún canje, la renovación queda cubierta y le quedan $2.000 a favor. La siguiente cuota baja a $8.000 si mantiene el mismo plan y no recibe nuevos canjes.

El CSV de Superadmin separa canjes recibidos, reutilizados, descuento, monto a pagar y saldo a favor. El cupo vencido se muestra al cerrar el mes. La [cuenta corriente](cobros-membresias.md) distingue el descuento por canjes de los pagos aplicados a una orden. El piloto no ejecuta cobros ni transferencias.

## Actualización de una feria en curso

La migración conserva saldos e historial. Las compras previas quedan fuera del cálculo de los planes. Las propuestas pendientes que descontaban una comisión se cancelan sin débito para pedir una nueva confirmación con los importes correctos. El historial mensual comienza en el mes de instalación e incluye meses sin actividad. La pausa de un puesto bloquea nuevas operaciones y mantiene el plan.
