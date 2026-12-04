# tuCliente | Definición inicial del producto

Borrador de trabajo del 4 de diciembre de 2026. Sirve de base para discutir los próximos features. Las cifras están expresadas en pesos argentinos.

## Qué ofrece

tuCliente permite que comercios independientes compartan un programa de fidelización. El cliente junta créditos con compras en locales adheridos y los convierte en sellos que tienen el mismo valor en toda la red. Cada local puede ofrecer promociones propias para que los clientes de otros comercios tengan un motivo para visitarlo.

La primera versión será una web que el cliente puede abrir desde su teléfono y el comercio, desde la computadora que ya usa en caja. La aplicación móvil queda para una etapa posterior.

## Argumento para sumar comercios

> Si de cada café de $6.000 te quedan $1.800 después de los costos variables, aportar un 3% son $180 cada vez que te piden sellos. Por cada diez cafés que suman sellos, alcanza con vender uno más gracias a la red para cubrir el aporte. Esa venta puede venir de alguien que juntó sus sellos en la librería de al lado y eligió tu cafetería para usarlos.

**Cuándo alcanza con una venta de cada treinta.** Si vendiste 30 cafés y te pidieron sellos en 10, aportaste $1.800 en total. Si sin la red habrías vendido 29, el margen del café adicional cubre exactamente ese aporte. Si habrías vendido los 30 igual, el aporte sigue siendo un costo de $1.800. El 3% es un escenario para el piloto y el 30% de margen es ilustrativo.

**Cómo hacer la cuenta con cada dueño.** Multiplicá los pesos vendidos en compras que pidieron sellos por la tasa de aporte. Dividí ese costo por el margen de contribución del local expresado como decimal. El resultado son los pesos de ventas adicionales que necesita generar la red para cubrir el aporte. Trabajar en pesos también sirve cuando los tickets tienen distintos importes.

**Qué mostrar en el piloto.** Registrar el aporte del período y cuántas personas hicieron su primera compra registrada en el local usando sellos de otro comercio. Esas primeras visitas muestran cómo circulan los clientes. Para estimar cuántas ventas sumó la red, comparar la evolución de ventas y margen con la de un grupo comparable que todavía no participa.

## Cómo se reparten los pesos

Cada comercio aporta el **2% del importe de las compras en las que el cliente pide acumular sellos**. Si el cliente no pide la devolución, el aporte de esa compra es $0. Seven Cats cobra el **10% del aporte** y el 90% restante se acredita al cliente. Cada sello vale **$500**.

| Compra en la que el cliente pide sellos | Aporte del comercio | Ingreso de Seven Cats | Crédito para el cliente |
|---|---:|---:|---:|
| Café de $6.000 | $120 | $12 | $108 |
| Libro de $19.000 | $380 | $38 | $342 |
| Total de ambas compras | $500 | $50 | $450 |

Partiendo de cero, la billetera de ese cliente muestra **0 sellos disponibles, $450 acumulados y $50 para el próximo sello**. Otra compra de $3.000 suma $54. La billetera pasa a mostrar **1 sello y $4 de avance**. Se emite un sello al alcanzar exactamente $500 y tantos sellos como tramos completos haya cubierto una compra. El crédito fraccionario se conserva entre comercios y compras. Solo los sellos enteros se pueden usar en caja.

El 1,8% de cada compra participante respalda los beneficios. Abarca tanto los sellos disponibles como los créditos todavía insuficientes para completar uno. Convertir créditos en sellos es cambiar la unidad de un mismo saldo. Cobrar una segunda comisión al canjear reduciría el valor prometido al comercio.

## Qué pasa en el mostrador

- **Descuento.** En una compra de $6.000, tres sellos descuentan $1.500. El cliente paga $4.500 y la red liquida $1.500 a Bruma. Si un descuento cubriría más que el ticket, proponemos limitarlo al número de sellos enteros que entren en el precio. Los demás siguen disponibles.
- **Premio del local.** Bruma puede ofrecer ese café por tres sellos. El cliente entrega tres y paga $0. Bruma acepta cobrar $1.500 de la red por el producto que decidió promocionar. El mapa debe mostrar el precio en sellos y las condiciones antes de que el cliente vaya al local.
- **Liquidación.** El comercio que acepta un sello validado tiene $500 a cobrar. Recomendamos un resumen periódico por comercio con aportes, comisiones incluidas en esos aportes, canjes aceptados, cobros ya realizados y saldo a pagar o cobrar. El crédito del cliente y los fondos para honrarlo deben poder conciliarse aunque cierre el local que originó la compra. El mecanismo de fondeo y la frecuencia de pago requieren acuerdo.

## Experiencia inicial propuesta

**En la caja del comercio.** Durante el alta, el responsable confirma el local, su ubicación y cómo se efectuarán los aportes y reintegros. En el uso diario alcanza con iniciar sesión en el navegador. Si el cliente quiere sumar, el cajero carga el importe y la referencia del ticket. La web calcula el crédito y muestra un QR y un código corto equivalentes para esa compra. En el flujo propuesto, la red registra el aporte cuando se acredita el ticket a la cuenta del cliente.

**En la billetera del cliente.** El cliente escanea el QR con el celular o carga el código corto en la web. Puede identificarse durante el primer reclamo y recuperar esa misma compra al volver. La pantalla confirma el comercio, el importe, el crédito obtenido, los sellos disponibles y cuánto falta para el siguiente. Una compra solo se acredita una vez. Volver a abrirla muestra su estado.

**Alternativa por nombre.** Si el cliente ya está registrado y prefiere identificarse en caja, el nombre y apellido sirven para buscarlo. En caso de coincidencias, el cajero confirma un segundo dato, por ejemplo el número de socio o los últimos dígitos del teléfono. La compra se vincula a esa cuenta y el QR de la venta queda consumido. Para gastar sellos, el cliente autoriza desde su billetera con un código de canje de un solo uso, que el cajero puede teclear. El local no necesita cámara, lector ni instalación.

**En el mapa.** Cada local adherido tiene una ficha con ubicación, regla común de acumulación y promociones vigentes. Una persona puede mirar dónde comprar para sumar y dónde hay un premio que le interesa. En caja, el local consulta los canjes pendientes de liquidación y los ya pagados.

## Economía de Seven Cats

Por cada $1.000.000 de compras en las que los clientes piden sellos, la red recauda $20.000. De ese monto, $18.000 respaldan beneficios y $2.000 son ingresos de Seven Cats antes de costos. Los créditos todavía sin canjear siguen siendo fondos comprometidos con el programa.

Un local factura $20.000.000 en el mes y sus clientes piden sellos en compras que suman $10.000.000. El local aporta **$200.000**. De ese aporte, **$180.000** quedan en créditos de clientes y **$20.000** son ingresos brutos de Seven Cats. El 50% de participación del ejemplo se mide en pesos vendidos.

Con un costo de cobranza ilustrativo del 1% del aporte ($2.000) y $2.000 mensuales por atender al local, quedan $16.000 por local para cubrir costos fijos. Si esos costos fijos suman $1.000.000 mensuales, hacen falta **63 locales** con ese volumen y esa participación para alcanzar el equilibrio antes de impuestos. El cálculo supone costo adicional cero por ticket y se puede actualizar con las cifras del piloto.

## Decisiones para la siguiente conversación

1. **Plazo para reclamar una compra.** Definir cuánto tiempo tiene el cliente para acreditar un ticket mediante QR o código y cómo consulta el cajero si ya fue acreditado.
2. **Qué importe vuelve a acumular.** Definir cómo tratar las devoluciones y la parte de un nuevo ticket cubierta con sellos. Para el piloto proponemos calcular crédito nuevo sobre lo que efectivamente paga el cliente y revertir los movimientos de las compras anuladas. Falta acordar el tratamiento si los sellos ya fueron utilizados.
3. **Cómo se garantiza el reintegro.** Comparar un aporte anticipado por comercio con un cierre periódico garantizado. Definir quién mantiene el respaldo, qué pasa ante un impago y en qué fecha cobra el local. Validar costos y modalidad con el proveedor antes de operar con dinero real.
4. **Validación en caja.** Probar QR, código y búsqueda asistida en un turno real. Medir el tiempo de atención, el porcentaje del importe vendido en el que se pidió acumular sellos y el costo operativo por local. Con esos datos se puede recalcular el punto de equilibrio y cerrar los features.

La demo v0.1 documentada en el repositorio ya tiene compras, clientes, premios, códigos de canje y un historial local en el navegador. La definición nueva reemplaza los acuerdos de conversión entre pares por un valor común y requiere compartir el saldo y las operaciones entre dispositivos.
