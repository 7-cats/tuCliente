# tuCliente | Definición inicial del producto

Borrador de trabajo del 4 de diciembre de 2026. Sirve de base para discutir los próximos features. Las cifras están expresadas en pesos argentinos.

## Qué ofrece

tuCliente permite que comercios independientes compartan un programa de fidelización. El cliente junta créditos con compras en locales adheridos y los convierte en sellos que tienen el mismo valor en toda la red. Cada local puede ofrecer promociones propias para que los clientes de otros comercios tengan un motivo para visitarlo.

La primera versión será una web que el cliente puede abrir desde su teléfono y el comercio, desde la computadora que ya usa en caja. La aplicación móvil queda para una etapa posterior.

## Cómo se reparten los pesos

Los comercios acuerdan una tasa común sobre sus ventas brutas. Para esta versión de la definición se usa un aporte del **2%**, una comisión de Seven Cats del **10% del aporte** y un valor de **$500 por sello**. El aporte incluye la comisión.

| Venta bruta | Aporte del comercio | Ingreso de Seven Cats | Crédito para el cliente |
|---|---:|---:|---:|
| Café de $6.000 | $120 | $12 | $108 |
| Libro de $19.000 | $380 | $38 | $342 |
| Total de ambas compras | $500 | $50 | $450 |

Partiendo de cero, la billetera de ese cliente muestra **0 sellos disponibles, $450 acumulados y $50 para el próximo sello**. Otra compra de $3.000 suma $54. La billetera pasa a mostrar **1 sello y $4 de avance**. Se emite un sello al alcanzar exactamente $500 y tantos sellos como tramos completos haya cubierto una compra. El crédito fraccionario se conserva entre comercios y compras. Solo los sellos enteros se pueden usar en caja.

El 1,8% de la venta respalda los beneficios. Abarca tanto los sellos disponibles como los créditos todavía insuficientes para completar uno. Convertir créditos en sellos es cambiar la unidad de un mismo saldo. Cobrar una segunda comisión al canjear reduciría el valor prometido al comercio.

## Qué pasa en el mostrador

- **Descuento.** En una compra de $6.000, tres sellos descuentan $1.500. El cliente paga $4.500 y la red liquida $1.500 a Bruma. Si un descuento cubriría más que el ticket, proponemos limitarlo al número de sellos enteros que entren en el precio. Los demás siguen disponibles.
- **Premio del local.** Bruma puede ofrecer ese café por tres sellos. El cliente entrega tres y paga $0. Bruma acepta cobrar $1.500 de la red por el producto que decidió promocionar. El mapa debe mostrar el precio en sellos y las condiciones antes de que el cliente vaya al local.
- **Liquidación.** El comercio que acepta un sello validado tiene $500 a cobrar. Recomendamos un resumen periódico por comercio con aportes, comisiones incluidas en esos aportes, canjes aceptados, cobros ya realizados y saldo a pagar o cobrar. El crédito del cliente y los fondos para honrarlo deben poder conciliarse aunque cierre el local que originó la compra. El mecanismo de fondeo y la frecuencia de pago requieren acuerdo.

## Experiencia inicial propuesta

**En la caja del comercio.** Durante el alta, el responsable confirma el local, su ubicación y cómo se efectuarán los aportes y reintegros. En el uso diario alcanza con iniciar sesión en el navegador. Para acreditar una venta, el cajero carga el importe y la referencia del ticket. La web calcula el crédito y muestra un QR y un código corto equivalentes para esa compra.

**En la billetera del cliente.** El cliente escanea el QR con el celular o carga el código corto en la web. Puede identificarse durante el primer reclamo y recuperar esa misma compra al volver. La pantalla confirma el comercio, el importe, el crédito obtenido, los sellos disponibles y cuánto falta para el siguiente. Una compra solo se acredita una vez. Volver a abrirla muestra su estado.

**Alternativa por nombre.** Si el cliente ya está registrado y prefiere identificarse en caja, el nombre y apellido sirven para buscarlo. En caso de coincidencias, el cajero confirma un segundo dato, por ejemplo el número de socio o los últimos dígitos del teléfono. La compra se vincula a esa cuenta y el QR de la venta queda consumido. Para gastar sellos, el cliente autoriza desde su billetera con un código de canje de un solo uso, que el cajero puede teclear. El local no necesita cámara, lector ni instalación.

**En el mapa.** Cada local adherido tiene una ficha con ubicación, regla común de acumulación y promociones vigentes. Una persona puede mirar dónde comprar para sumar y dónde hay un premio que le interesa. En caja, el local consulta los canjes pendientes de liquidación y los ya pagados.

## Economía de Seven Cats

Por cada $1.000.000 de ventas brutas alcanzadas por el programa, la red recauda $20.000. De ese monto, $18.000 respaldan beneficios y $2.000 son ingresos de Seven Cats antes de costos. Los créditos todavía sin canjear siguen siendo fondos comprometidos con el programa.

Como ejemplo de escala, un local con $20 millones mensuales de ventas alcanzadas genera $40.000 de comisión bruta. Si cobrar los aportes cuesta el 1% del dinero recaudado y atender el local cuesta $2.000 mensuales, cada local deja $34.000 para cubrir los costos fijos. Con $1 millón de costos fijos mensuales hacen falta 30 locales de ese tamaño para alcanzar el equilibrio operativo. El supuesto de cobranza es ilustrativo y se calcula sobre el aporte, no sobre la venta completa. El estimado es anterior a impuestos y depende de los costos reales de adquisición, soporte, infraestructura, cobranza y liquidación.

## Decisiones para la siguiente conversación

1. **Cómo acreditar las ventas brutas.** La base planteada incluye todas las ventas. Un QR permite reclamar una compra, pero no acredita por sí solo la facturación total. Para respetar la base propuesta con una computadora, una opción es que el comercio declare el total del cierre de caja y que la red lo concilie con las ventas reclamadas. Hay que acordar qué destino tiene la parte de los beneficios de tickets sin titular y durante cuánto tiempo se puede reclamar. Si se elige aportar solo sobre las compras registradas de participantes, cambia la base contractual y también la rentabilidad.
2. **Qué importe vuelve a acumular.** Definir cómo tratar las devoluciones y la parte de un nuevo ticket cubierta con sellos. Para el piloto proponemos calcular crédito nuevo sobre lo que efectivamente paga el cliente y revertir los movimientos de las compras anuladas. Falta acordar el tratamiento si los sellos ya fueron utilizados.
3. **Cómo se garantiza el reintegro.** Comparar un aporte anticipado por comercio con un cierre periódico garantizado. Definir quién mantiene el respaldo, qué pasa ante un impago y en qué fecha cobra el local. Validar costos y modalidad con el proveedor antes de operar con dinero real.
4. **Validación en caja.** Probar QR, código y búsqueda asistida en un turno real. Medir tiempo de atención, proporción de compras identificadas y costo operativo por local. Con esos datos se puede recalcular el punto de equilibrio y cerrar los features.

La demo v0.1 documentada en el repositorio ya tiene compras, clientes, premios, códigos de canje y un historial local en el navegador. La definición nueva reemplaza los acuerdos de conversión entre pares por un valor común y requiere compartir el saldo y las operaciones entre dispositivos.
