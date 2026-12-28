# tuCliente | Definición inicial del producto

Definición del piloto, actualizada el 12 de diciembre de 2026. Las cifras están expresadas en pesos argentinos.

## Qué ofrece

tuCliente permite que comercios independientes compartan un programa de fidelización. El cliente junta créditos con compras en locales adheridos y los convierte en sellos que tienen el mismo valor en toda la red. Cada local puede ofrecer promociones propias para que los clientes de otros comercios tengan un motivo para visitarlo.

El cliente puede abrir la web desde el teléfono y el comercio desde la computadora que ya usa en caja. Los proyectos para Android e iOS comparten las operaciones y el servidor del piloto. El [panel de Seven Cats](../README.md#operar-el-piloto) permite administrar comercios, accesos, promociones, reclamos y cierres. Cada responsable puede comparar la actividad de su local con la del período anterior.

## Argumento para sumar comercios

> Si de cada café de $6.000 te quedan $1.800 después de los costos variables, aportar un 5% son $300 cada vez que te piden sellos. Si vendiste seis cafés que sumaron y uno de esos seis lo vendiste gracias a la red, los $1.800 de margen de esa venta cubren el aporte por los seis.

**Qué ventas cuentan.** Si esos seis cafés se habrían vendido igual, el aporte sigue siendo un costo de $1.800. El 30% de margen es ilustrativo. Cada comercio hace la cuenta con su propio margen.

**Cómo hacer la cuenta con cada dueño.** Multiplicá los pesos vendidos en compras que pidieron sellos por la tasa de aporte. Dividí ese costo por el margen de contribución del local expresado como decimal. El resultado son los pesos de ventas adicionales que necesita generar la red para cubrir el aporte. Trabajar en pesos también sirve cuando los tickets tienen distintos importes.

**Qué mostrar en el piloto.** Registrar el aporte del período y cuántas personas hicieron su primera compra registrada en el local usando sellos de otro comercio. Esas primeras visitas muestran cómo circulan los clientes. Para estimar cuántas ventas sumó la red, comparar la evolución de ventas y margen con la de un grupo comparable que todavía no participa.

## Cómo se reparten los pesos

El comercio aporta el **5% de lo que el cliente efectivamente paga** en las compras que reclama. La parte cubierta con sellos queda fuera del cálculo. Si nadie reclama el ticket, el aporte es $0. Seven Cats cobra el **10% del aporte** (IVA incluido en la proyección vigente) y el 90% restante se acredita al cliente. Cada sello vale **$500**.

| Compra pagada íntegramente con dinero | Aporte del comercio | Comisión de Seven Cats con IVA | Crédito para el cliente |
|---|---:|---:|---:|
| Café de $6.000 | $300 | $30 | $270 |
| Libro de $19.000 | $950 | $95 | $855 |
| Total de ambas compras | $1.250 | $125 | $1.125 |

Partiendo de cero, después del café la billetera muestra **$270 de avance**. Después del libro muestra **2 sellos disponibles y $125 de avance**. Se emite un sello por cada tramo completo de $500. El crédito fraccionario se conserva entre comercios y compras. Solo los sellos enteros se pueden usar en caja.

El 4,5% del importe pagado en cada compra reclamada respalda los beneficios, tanto los sellos disponibles como el avance hacia el próximo. La comisión se cobra una sola vez, al acreditar la compra.

## Qué pasa en el mostrador

- **Descuento.** En una compra de $6.000, tres sellos descuentan $1.500. El cliente paga $4.500 y la red liquida $1.500 a Bruma. Si un descuento cubriría más que el ticket, proponemos limitarlo al número de sellos enteros que entren en el precio. Los demás siguen disponibles.
- **Premio del local.** Bruma puede ofrecer ese café por tres sellos. El cliente entrega tres y paga $0. Bruma acepta cobrar $1.500 de la red por el producto que decidió promocionar. El mapa debe mostrar el precio en sellos y las condiciones antes de que el cliente vaya al local.
- **Compra con sellos y dinero.** En el descuento del ejemplo, el aporte del local es el 5% de $4.500 ($225) si el cliente reclama la compra. El cliente acumula $202,50 y Seven Cats factura $22,50. Una compra cubierta enteramente con sellos genera $0 de crédito nuevo.
- **Devolución.** Si el cliente devuelve una compra, recupera en su billetera los sellos que usó para pagarla.
- **Liquidación.** El ticket entra en el cierre del mes en que se acredita el saldo en la billetera, según la fecha y hora de Argentina. Si se emite y reclama el 31 de enero, pero se acredita el 1 de febrero, entra en febrero. A fin de mes se suman los aportes del comercio, se descuentan los canjes que aceptó a $500 por sello y se incorporan las devoluciones y los pagos registrados. Cada comercio paga o cobra la diferencia. Si debe aportar $100.000 y tiene $70.000 a cobrar por canjes, su saldo a pagar es $30.000.

## Experiencia inicial propuesta

**Desde el portal del local.** El comercio cobra como siempre. Si el cliente pide sumar en caja, el cajero entra en «Acreditar compra», identifica la cuenta y carga el ticket con el importe pagado en dinero. El sistema calcula el crédito, el cajero lo confirma y el saldo queda disponible en la billetera. La carga queda en el historial del local con su referencia y el cajero que la realizó. Durante el alta, el responsable confirma el local y sus puntos de venta.

**Por QR.** El cliente también puede iniciar el reclamo escaneando el QR de su factura desde la web de tuCliente. La web lee el importe y reconoce el comprobante. Si el ticket ya fue acreditado en el portal, muestra ese estado. Si hubo un canje en esa venta, toma la parte pagada en dinero. Si el comprobante no tiene un QR compatible o hace falta confirmar los datos, el cajero puede asistir desde el portal. Un QR fijo en el mostrador puede abrir la web para quien llega por primera vez.

**En la billetera del cliente.** El cliente tiene **24 horas desde la emisión del ticket** para reclamar la compra. Por ejemplo, un ticket emitido el lunes a las 18 h se puede reclamar hasta el martes a las 18 h, incluso si cambia el mes. La web necesita la fecha y hora de emisión para calcular el vencimiento. Si el QR solo trae la fecha, hay que obtener la hora del ticket o de la caja. El cliente puede identificarse en el primer reclamo. Ve el comercio, el importe pagado en dinero y el crédito que sumará. Al validar y acreditar el ticket se registran el aporte, la comisión y el crédito. Cada ticket se acredita una sola vez. Si se vuelve a escanear, la web indica que ya fue acreditado o que venció, según corresponda.

**Identificación en caja.** El cajero pide el DNI del cliente y lo ingresa con o sin puntos. Como alternativa, puede buscar por nombre y apellido, con cualquier combinación de mayúsculas y tildes. Ante dos coincidencias, identifica la cuenta por DNI. La compra queda acreditada a esa cuenta aunque después se escanee el mismo comprobante. Para gastar sellos, el local puede enviar una solicitud por DNI y el cliente aprueba o rechaza el detalle en su billetera. Si el cliente inicia el canje, autoriza la cantidad para un local y presenta un código de un solo uso. El débito se registra cuando la otra parte confirma. El local no necesita cámara, lector ni instalación.

**En el mapa.** Cada local adherido tiene una ficha con ubicación, regla común de acumulación y promociones vigentes. Una persona puede mirar dónde comprar para sumar y dónde hay un premio que le interesa. En caja, el local consulta los canjes pendientes de liquidación y los ya pagados.

## Economía de Seven Cats

Un local con $10.000.000 mensuales pagados en dinero en compras reclamadas aporta **$500.000**. Los clientes reciben **$450.000** en créditos y Seven Cats factura **$50.000 con IVA incluido**. Con los supuestos vigentes de la proyección, quedan $37.534 por local para cubrir la estructura. Con $1.000.000 mensuales de costos fijos, se alcanza el equilibrio con **27 locales** de ese volumen y la meta de $500.000 mensuales de ganancia operativa con **40 locales**. La tarifa de custodia sigue pendiente.

## Validación del piloto y decisiones pendientes

**Prueba en caja acordada.** Probar tickets reales en los primeros locales con distintos medios de pago, incluido un canje parcial. Medir cuántas compras se acreditan sin reingresar el importe, cuánto tarda el reclamo y qué proporción del monto vendido participa. Comprobar el comportamiento al repetir un escaneo y al reclamar cerca del vencimiento. La prueba está pendiente.

**Fondos de terceros.** En el modelo acordado, Seven Cats mantiene y administra por cuenta de terceros el dinero cobrado para respaldar los créditos y pagar los canjes. La rendición de esos fondos se lleva por separado de la comisión de Seven Cats. Tras el cierre mensual, el importe que respalda créditos pendientes de canje sigue afectado al programa. Quedan por concretar la cuenta y el contrato que instrumenten esta operatoria, los aranceles, el respaldo ante impagos y la fecha efectiva de transferencia.

La demo v0.1 documentada en el repositorio ya tiene compras, clientes, premios, códigos de canje y un historial local en el navegador. La definición nueva reemplaza los acuerdos de conversión entre pares por un valor común y requiere compartir el saldo y las operaciones entre dispositivos.
