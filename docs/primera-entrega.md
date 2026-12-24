# Primera entrega de tuCliente

Alcance propuesto para el piloto web. La unidad de prueba es **un cliente que gana un sello en un comercio, lo usa en otro y puede ver qué pasó con su saldo**. Al terminar el mes, ambos comercios deben poder explicar su liquidación con esas mismas compras. Para arrancar proponemos dos locales cercanos de rubros distintos, por ejemplo una cafetería y una librería. Los comercios de los ejemplos son ilustrativos.

## Qué recibe cada participante

| Quién | Qué puede hacer en la primera versión |
|---|---|
| Cliente, desde su celular | Abrir la web, identificarse, escanear un ticket, confirmar cuánto suma y consultar la misma billetera desde otro dispositivo. En el mapa ve los dos locales, sus horarios y una promoción en sellos si la ofrecen. En el segundo local elige un descuento o un premio y muestra su código de canje. |
| Cajero, desde el portal del local | Identificar al cliente que pide sumar, cargar su compra y acreditarle el crédito directamente. Puede consultar las cargas de su caja, aceptar un canje y registrar una devolución desde la computadora habitual. |
| Responsable del comercio | Definir una promoción sencilla, por ejemplo un café por tres sellos. Consultar aportes, canjes, devoluciones y el saldo mensual a pagar o cobrar, con el detalle por operación. |
| Seven Cats | Dar de alta ambos comercios y sus cajas, cargar las promociones acordadas, revisar reclamos pendientes y emitir el cierre. Distinguir aportes pendientes de cobro, fondos recibidos por cuenta de terceros, canjes por pagar y comisión propia. |

## Cómo funciona en caja

**Desde el portal del local.** Cuando el cliente pide sumar, el cajero abre «Acreditar compra» y pide el DNI, que admite con o sin puntos. También puede buscar por nombre y apellido sin distinguir mayúsculas ni tildes. Si hay homónimos, pide el DNI. Selecciona la venta o ingresa la referencia del ticket, la hora de emisión y el importe pagado en dinero. Antes de confirmar ve el cliente, el ticket y el crédito calculado. Por ejemplo, si pagó $12.000, el botón dice «Acreditar $540». Al confirmar, el crédito aparece en la billetera del cliente y la operación en el historial del local. El cliente puede guardar el celular durante toda la carga.

**Primera compra de un cliente.** Si la búsqueda por DNI no encuentra una cuenta, la caja ofrece el alta con nombre y apellido. El cliente recibe su clave de billetera y el cajero sigue con el ticket en la misma pantalla. Si dos locales registran el mismo DNI al mismo tiempo, ambos encuentran la misma billetera.

**Sellos y promociones en la billetera.** Cada sello entero tiene su propio dibujo. El crédito pendiente para el siguiente se muestra aparte. El responsable del local puede publicar beneficios con un precio en sellos, editar las condiciones o pausarlos. El cliente ve qué comercio ofrece cada beneficio y si ya reunió los sellos necesarios.

**Desde el celular del cliente.** El comercio cobra con sus medios habituales. Desde «Sumar sellos», el cliente escanea el QR de su factura. La web recupera el importe en los comprobantes compatibles y muestra el local, lo pagado en dinero y el crédito a sumar. Si la factura es anónima, la caja vincula la venta al cliente mediante un código de un solo uso o una confirmación. Cuando falten la hora, el detalle del pago con sellos o un QR compatible, el cajero completa o confirma los datos con el ticket a la vista. El portal y el QR identifican la misma compra.

El cliente tiene **24 horas desde la emisión** para reclamar. Un reclamo presentado a tiempo puede quedar pendiente de verificación. Al acreditarse, la billetera muestra los sellos enteros de **$500** y los pesos que lleva para el siguiente. El comercio aporta **5% de lo pagado en dinero** por las compras reclamadas. El cliente acumula **4,5%** y Seven Cats factura **0,5%**, con IVA incluido en la proyección vigente.

Para gastar, el cliente autoriza la cantidad de sellos en su billetera y el cajero confirma el código. Ambas pantallas muestran el resultado de la misma operación. Si se devuelve la compra, la billetera recupera los sellos usados. A fin de mes cada comercio paga o cobra la diferencia. El aporte entra en el mes en que se acredita el saldo, en hora argentina.

**Canje iniciado en caja.** El cajero busca el DNI y envía a la billetera una solicitud con el ticket y el descuento o promoción elegidos. El cliente revisa el detalle y aprueba o rechaza desde su sesión. Si inicia el canje en su billetera, autoriza el beneficio para el comercio elegido y presenta un código de un solo uso. Ambos recorridos tienen cinco minutos de vigencia. El estado confirmado es el comprobante para aplicar el descuento o entregar el premio.

## Qué hacemos a mano durante el piloto

Seven Cats configura locales y promociones con cada dueño. La primera entrega calcula y conserva el cierre, y permite registrar y conciliar cada cobro o pago con su referencia. En la prueba técnica se simulan las transferencias. Para liquidar dinero real deben estar instrumentados la cuenta, el contrato y el circuito de fondos de terceros. La integración bancaria automática, las integraciones específicas con sistemas de caja y el alta autoservicio de comercios quedan para entregas posteriores.

## Prueba de aceptación

La prueba empieza con una billetera vacía y las sesiones de dos locales. Se hace desde un celular y las cajas de ambos comercios. Los importes siguientes son resultados esperados para el mismo mes.

| Paso | Qué debe observarse |
|---|---|
| 1. El cliente paga $12.000 en la cafetería y pide sumar. El cajero le acredita la compra desde el portal del local. | El historial de caja muestra una acreditación de $540. La billetera del cliente muestra **1 sello y $40 de avance**, incluso si vuelve a entrar desde otro dispositivo. |
| 2. Encuentra la librería en el mapa. Compra por $6.000, usa el sello, paga $5.500 y reclama esa compra por QR. | La librería ve $500 a cobrar por el canje. El cliente suma $247,50 por la parte pagada en dinero y queda con **$287,50**. |
| 3. Seven Cats genera el cierre de ese mes. | **La cafetería paga $600 y la librería cobra $225 netos**. De los $375 netos que ingresan al saldarse ambas cuentas, $287,50 respaldan el crédito pendiente y $87,50 corresponden a la comisión con IVA. Repetir el cierre devuelve el mismo extracto. |
| 4. Después del cierre se devuelve la compra de la librería. | El cliente recupera **1 sello de $500**. El ajuste del local queda vinculado al canje original en el período abierto. Repetir la devolución produce el mismo resultado. |

También se prueba un canje de la promoción publicada por su precio en sellos. Antes de pasar al mostrador deben funcionar estos casos:

- Un ticket sin reclamar genera aporte cero. Si el local ya acreditó un ticket, escanearlo devuelve «Ya acreditado». Si se escaneó primero, el cajero ve ese estado al cargarlo. En ambos órdenes quedan un solo crédito, un solo aporte y una sola comisión.
- Una compra emitida el 31 a las 23:00 y reclamada a las 23:50 puede acreditarse el 1 a las 00:05. Entra en el mes nuevo. Un primer reclamo pasadas las 24 horas figura vencido.
- Si dos cajas intentan consumir el último sello, solo una confirma el canje. Si se interrumpe la conexión, al volver se puede consultar el resultado sin repetir el movimiento.
- Cada cliente ve su billetera y cada comercio ve sus operaciones y su extracto con su propia sesión.

## Cómo evaluamos el piloto

Durante la prueba en mostrador, medir qué porcentaje de reclamos pudo leer el importe sin volver a teclearlo y cuánto tardó atenderlos. Para evaluar la utilidad de la red, contar cuántos clientes hicieron su primera compra registrada en B con un canje después de haber acumulado en A. Esa visita se puede observar directamente. Saber si fue una venta adicional requiere una comparación posterior. Al cierre, contrastar los extractos de ambos comercios con los movimientos del período y explicar cualquier diferencia.

El [piloto local](../README.md#operar-el-piloto) incluye el mapa, las promociones, la acreditación manual o por QR, las facturas con revisión de caja, el canje iniciado por ambas partes, la devolución de sellos y el cierre mensual simulado. Seven Cats gestiona comercios y accesos. Los responsables consultan métricas y liquidaciones de su local. La [guía móvil](app-movil.md) describe las versiones para Android e iOS. La [definición del producto](producto.md) incluye las reglas y el [diseño de arquitectura](arquitectura-multicomercio.md) describe el recorrido.
