# Arquitectura de tuCliente multicomercio

Diseño propuesto para el piloto web · 7 de diciembre de 2026. Las reglas acordadas están en la [definición del producto](producto.md). Los importes de los ejemplos son pesos argentinos.

El [ensayo del cierre y diseño de conciliación](conciliacion-transferencias.md) detalla cómo identificar el pago de cada comercio y cómo tratar transferencias sin confirmar.

## Qué vamos a construir

Un cliente tiene una billetera para toda la red. Una compra reclamada en una cafetería puede completar un sello que el cliente usa en una librería. El cajero opera desde un navegador y el comercio recibe un resumen mensual que explica cada peso a pagar o cobrar. La primera versión debe demostrar ese recorrido completo entre dos comercios y dos dispositivos.

Propongo mantener React, Vite y TypeScript, incorporar una API en Node.js y usar PostgreSQL como fuente de verdad. Para el piloto propongo Supabase administrado para PostgreSQL y autenticación, una opción que ya contemplaba el repositorio. El backend será un monolito modular para que cada operación registre en una misma transacción sus efectos sobre la compra, la billetera y las cuentas del comercio. Una tarea de fondo del mismo proyecto consulta proveedores y prepara los cierres. La futura app móvil usará la misma API. [Autenticación de Supabase](https://supabase.com/docs/guides/auth)

```mermaid
flowchart TB
    U["Cliente · web móvil"] --> API["API de tuCliente"]
    C["Comercio · caja y responsable"] --> API
    O["Seven Cats · operación"] --> API
    API --> AUTH["Identidad y sesiones"]
    API --> DB[("PostgreSQL · operaciones, libro y cierres")]
    J["Tareas de verificación y liquidación"] <--> DB
    J <--> V["Caja integrada o constatación fiscal"]
    J <--> P["Banco o proveedor de cobros y transferencias"]
```

## Qué se aprovecha de la demo

| Pieza actual | Cambio en el piloto |
|---|---|
| [Rutas](../src/App.tsx), componentes y pantallas de caja, premios y billetera | Conservar la base visual. Dar a cliente, cajero, responsable y operador accesos propios. La billetera pasa a mostrar saldo de red y avance en pesos. |
| [Estado y sesión en el navegador](../src/data/store.tsx) | Reemplazar el acceso a la base completa y la selección libre de identidad por consultas a la API con sesión verificada. Se puede recordar la última vista en el dispositivo. |
| [Reglas](../src/domain/rules.ts), [servicios](../src/domain/services.ts) y [consultas](../src/domain/queries.ts) | Aprovechar el patrón de lógica de dominio testeable. Sustituir reglas por comercio, acuerdos de conversión y saldo por par cliente/comercio. La devolución se registra como movimiento nuevo y la compra sigue en el historial. |
| [Datos de ejemplo](../src/data/seed.ts) y [despliegue estático](../.github/workflows/deploy-production.yml) | Mantener la demo como referencia. El piloto empieza en un entorno separado con comercios autorizados y billeteras en cero. Los datos locales ficticios siguen sirviendo como escenarios de prueba. |

## Módulos y propiedad de los datos

| Módulo | Qué guarda y qué puede hacer |
|---|---|
| Identidad y comercios | Cuenta global del cliente, pertenencia del personal a comercios y sucursales, roles, puntos de venta fiscales autorizados. En el alta, Seven Cats vincula el comercio con sus puntos de venta y el responsable invita al personal. |
| Directorio y beneficios | Fichas públicas, ubicación, horarios, promociones vigentes, condiciones, stock y costo en sellos. El comercio administra sus propias ofertas. El mapa y la lista consultan el mismo catálogo. |
| Compras y reclamos | Una venta con sucursal, referencia de caja, comprobante, hora de emisión y origen del dato, importe pagado en dinero y canjes aplicados. Se conservan por separado los instantes de emisión, presentación del reclamo y acreditación del saldo. |
| Billetera y canjes | Una billetera por cliente, autorizaciones de canje de un solo uso y devoluciones vinculadas a la venta y al canje original. El saldo se obtiene de movimientos confirmados. |
| Contabilidad del programa | Un libro de movimientos inmutables registra lo que debe cada comercio, el crédito vigente de los clientes, los canjes a pagar y la comisión de Seven Cats. Guarda los importes y la versión de las reglas aplicada a cada operación. |
| Liquidación | Un estado de cuenta por comercio y mes, las operaciones incluidas, su importe neto y, por separado, los cobros o pagos efectivamente confirmados por el proveedor. |

**Relaciones en PostgreSQL.** Un comercio agrupa sucursales y cada sucursal declara sus puntos de venta. Cada cliente tiene una billetera única en la red. Una venta tiene una referencia estable en caja y puede incorporar después la clave del comprobante fiscal. La caja conserva el vínculo entre ambas referencias para que el ticket asistido y el escaneado no se acrediten dos veces. Cada operación contable tiene una referencia única a su origen y dos o más partidas que balancean en centavos. Los extractos se reconstruyen desde esas partidas. El saldo mostrado en pantalla puede guardarse para acelerar las consultas si se actualiza en la misma transacción y es posible recomponerlo desde el libro.

**Accesos.** El cliente consulta su billetera. El cajero confirma ventas y canjes de la sucursal asignada. El responsable administra locales, promociones y liquidaciones de su comercio. El operador de Seven Cats concilia la red, con registro del actor y el motivo de cada intervención. La API determina esos permisos a partir de la sesión en cada operación. La consulta pública del mapa expone únicamente los campos del directorio. El DNI normalizado es único en la red. La búsqueda alternativa por nombre completo admite diferencias de mayúsculas, acentos y espacios. Si coinciden varias cuentas, el cajero debe buscar por DNI. Las compras y sesiones referencian el identificador interno estable de la cuenta. Gastar sellos requiere autorización del cliente. Proponemos acceso por código al correo para arrancar con un solo canal y dejar el teléfono como alternativa a validar en caja.

## Del ticket a la billetera

El portal del local y la web del cliente son dos entradas a la misma operación. En el portal, un cajero autenticado inicia la acreditación a pedido del cliente. El servidor toma la sucursal y el usuario de la sesión, verifica la cuenta de destino y la referencia de venta, y calcula el crédito a partir del importe elegible. Al confirmar, registra el canal, el cajero y la cuenta beneficiaria junto con el movimiento. El reclamo iniciado por QR comparte la validación del plazo y la restricción de una acreditación por venta. El historial del local muestra solo las operaciones de su ámbito.

1. **Leer la compra.** El cliente abre la web y escanea el QR de su factura. La identidad fiscal del ticket es la combinación de CUIT emisor, punto de venta, tipo y número de comprobante. El servidor la asocia con un local adherido. El QR fijo del mostrador solo sirve para abrir la web.
2. **Completar los datos que faltan.** El QR fiscal contiene fecha e importe total. La hora exacta, el pago efectivo y la parte cubierta con sellos se reconstruyen con la venta de caja y el registro de canjes, o los confirma el cajero sobre esa venta. Es importante distinguir un ticket que ya refleja el descuento para evitar descontar los sellos dos veces. En locales sin integración, el cajero puede confirmar la referencia, hora e importe desde el navegador y entregar un código de reclamo de un solo uso. Ese código y el QR remiten a la misma venta. [Especificación del QR de ARCA](https://arca.gob.ar/fe/qr/documentos/QRespecificaciones.pdf)
3. **Vincular al comprador.** La web muestra comercio, importe elegible y crédito. El cliente identificado confirma el reclamo. Para un ticket anónimo, se propone vincular al comprador en caja con el código entregado o una confirmación puntual del cajero. Para un comprobante digital, una caja integrada puede entregar un enlace de un solo uso al cliente. La constatación fiscal sirve para verificar el comprobante. La caja aporta la evidencia de que corresponde a ese comprador y de que la venta se pagó. [Servicio de constatación de ARCA](https://www.arca.gob.ar/ws/WSCDCV1/WSCDC_manual_desarrollador_v.3.pdf)
4. **Aplicar el plazo.** El servidor registra el instante del reclamo y lo compara con la hora de emisión más 24 horas, incluido el instante límite. Si se presentó dentro del plazo y la verificación externa se demora, queda pendiente y conserva su hora de presentación. Los datos dudosos se resuelven en la caja del local. Un reclamo rechazado deja el ticket disponible para su comprador legítimo dentro del plazo.
5. **Acreditar una vez.** Con la validación completa, una transacción confirma el reclamo y registra aporte, comisión y crédito. Una restricción única permite una sola acreditación por venta, incluso si dos teléfonos, un QR y un código llegan a la vez. Un reintento del mismo cliente devuelve el resultado existente. Si ya reclamó otra persona, la respuesta protege su identidad. Una venta que nunca fue reclamada genera aporte cero.

**Cálculo.** El servidor guarda ARS en centavos enteros. Para el piloto se propone redondear el 5% del pago en dinero al centavo más próximo y luego el 10% de ese aporte para la comisión, con mitades hacia arriba. El crédito es la diferencia exacta. Así, crédito más comisión siempre coincide con el aporte. Cada $500 de saldo son un sello canjeable. El resto se muestra como avance. Mostrar un sello nuevo en pantalla no genera un segundo movimiento contable.

## Canjes y devoluciones

La caja también puede iniciar la autorización. Identifica al cliente por DNI, informa beneficio, cantidad y ticket, y envía el pedido a su billetera. La sesión del cliente puede aprobar o rechazar esa solicitud. En el sentido inverso, el cliente elige el local y el beneficio, y el cajero verifica el código antes de asociar el ticket y confirmar. El piloto usa cinco minutos de vigencia en ambos sentidos. La cuenta que inicia puede cancelar mientras el canje está pendiente. La operación confirmada guarda el cajero, el cliente, el ticket, el comercio receptor, el valor en centavos y la fecha de confirmación.

El cliente elige el local y autoriza un descuento en sellos enteros o una promoción con un precio en sellos. La API emite un código de vida corta ligado al cliente, local, beneficio y cantidad autorizada. El cajero lo ingresa en su computadora y lo asocia a la venta. Al confirmar el uso, el servidor comprueba vigencia, condiciones de la oferta, stock, saldo y estado del código. Para el descuento, limita la cantidad al importe que admite el ticket; para un premio del local rigen sus condiciones publicadas.

La emisión del código deja el saldo disponible hasta el canje. Al consumirlo, una sola transacción bloquea la billetera y los registros de código y stock, vuelve a comprobarlos, descuenta el saldo y reconoce al local $500 por sello. Dos cajas que intenten gastar el último sello obtienen como máximo un canje exitoso. Un código vencido o abandonado no mueve fondos. Ante una pérdida de conexión, la caja consulta el estado de la misma operación antes de repetirla. [Bloqueos por fila en PostgreSQL](https://www.postgresql.org/docs/current/explicit-locking.html)

**Devolución.** Si el cliente devuelve una compra, recupera los sellos que usó para pagarla. El registro referencia el canje original, devuelve ese valor a la billetera y ajusta el importe a cobrar del comercio por los mismos sellos. El máximo restituible es la cantidad efectivamente usada menos lo ya restituido. Repetir la confirmación devuelve el mismo resultado. El crédito que el cliente ya había ganado no se descuenta de sus próximas compras.

## Cómo cierran los pesos

El libro operativo usa partidas balanceadas por operación. En una acreditación se carga el aporte al comercio y se abonan el crédito a la billetera y la comisión facturada a Seven Cats. Al canjear, se reduce la obligación con el cliente y nace la obligación con el local receptor. Seven Cats mantiene los importes cobrados para créditos y canjes como fondos de terceros. En su libro separa los aportes a cobrar, el dinero efectivamente recibido por cuenta de terceros, los importes a liquidar a los comercios y su propia comisión. Concilia cada cobro o transferencia con el extracto del banco o proveedor.

Ejemplo con una billetera inicialmente vacía y dos compras reclamadas.

| Operación | Movimiento del cliente | Cuenta del comercio | Comisión con IVA |
|---|---:|---|---:|
| A cobra $12.000 en dinero | +$540 | A debe $600 | $60 |
| En B compra por $6.000, usa 1 sello y paga $5.500 | −$500 por el canje y +$247,50 por la compra | B tiene $500 a cobrar y debe $275 de aporte | $27,50 |
| Resultado | **$287,50 de saldo** | **A paga $600 y B cobra $225 netos** | **$87,50** |

Si ambos comercios saldan su cuenta, entran $375 netos. De ese importe, $287,50 respaldan la billetera y $87,50 corresponden a la comisión. Si después se devuelve el canje en B, se restituyen $500 al cliente y se ajustan $500 en la cuenta de B. La referencia al movimiento original permite explicar el ajuste incluso después de un cierre.

**Cierre a fin de mes.** El proceso toma los movimientos contabilizados en el período de Argentina, agrupa por comercio y calcula aportes menos canjes, con las devoluciones correspondientes. Asigna cada movimiento a un único estado de cuenta. Para evitar omisiones con escrituras concurrentes, la contabilización y el cierre coordinan la asignación del período en la base. Una vez cerrado, el período queda inmutable. Reejecutar el cierre devuelve el mismo estado. Un ajuste posterior figura en el siguiente período abierto con referencia al anterior.

**Corte por fecha de acreditación.** La misma transacción que acredita el saldo fija la hora de acreditación y asigna el aporte, el crédito y la comisión al mes de ese instante en `America/Argentina/Buenos_Aires`. Los reintentos conservan esa fecha y ese período. Por ejemplo, un ticket emitido el 31 de enero a las 23:00, reclamado a las 23:50 y acreditado el 1 de febrero a las 00:05 entra íntegramente en febrero. Las horas de emisión y reclamo sirven para comprobar el plazo de 24 horas.

**Transferencias.** Seven Cats calcula e instruye los cobros y pagos por diferencia. El banco o proveedor ejecuta los movimientos y devuelve las referencias de confirmación. El saldo del período y el pendiente de pago se muestran por separado. Cada transferencia se aplica una sola vez contra el estado de cuenta correspondiente. Las notificaciones repetidas se deduplican y los importes se concilian con el extracto. Si la respuesta es incierta, la tarea consulta la referencia antes de repetir un pago. Para el piloto técnico se usa un proveedor simulado. Quedan por concretar la cuenta y el contrato para manejar fondos de terceros, el respaldo ante impago, los aranceles y la fecha efectiva de transferencia.

**Control de cobertura.** Antes de liberar pagos y girar la comisión, Operaciones concilia el saldo disponible en custodia con los créditos pendientes de canje y los importes pendientes de pago a los locales. Los aportes registrados pero todavía impagos figuran aparte como cuentas a cobrar. Un faltante queda identificado por comercio y período para aplicar la política de fondeo acordada.

## Contrato entre las pantallas y la API

| Actor | Operaciones principales | Resultado visible |
|---|---|---|
| Cliente | Consultar mapa y ofertas, presentar y seguir un reclamo, ver la billetera y autorizar un canje | Importe elegible, estado del reclamo, saldo en pesos, sellos enteros, avance, movimientos y código de canje. |
| Caja | Acreditar una compra desde el portal del local, consultar sus cargas, confirmar un reclamo por QR, consumir un código y registrar una devolución | Cuenta beneficiaria, importe pagado, crédito calculado y referencia de la operación. En un canje también se muestra el valor a liquidar por la red. |
| Responsable | Gestionar sucursales, accesos y promociones. Consultar o descargar el extracto | Detalle por aporte, canje y devolución, total del cierre y pagos pendientes o confirmados. |
| Operación Seven Cats | Revisar incidencias, preparar y confirmar cierres y conciliar transferencias | Diferencias entre libro y proveedor, reclamos pendientes y trazabilidad desde el cierre hasta el ticket. |

La primera entrega puede implementarse con `POST /v1/reclamos`, `GET /v1/reclamos/{id}` y `GET /v1/mi-billetera`. Para caja, `POST /v1/canjes/{id}/confirmaciones` y `POST /v1/ventas/{id}/devoluciones` registran operaciones distintas. La API devuelve una referencia estable y el estado de la operación. La integración con ARCA, la caja comercial y el proveedor de cobros y transferencias queda detrás de adaptadores del servidor. Para la demo técnica, esos adaptadores pueden responder con datos de prueba identificados como tales.

Las operaciones que mueven saldo aceptan una clave de reintento asociada al actor y al contenido. Si se repite la clave con los mismos datos, la API devuelve la operación original. Si cambia el contenido, señala el conflicto. Además se controla la unicidad de la venta, del canje, de la devolución y de la referencia de pago en la base. El trabajo pendiente de verificación o transferencia se guarda en tablas de tareas. Los envíos externos se programan en la misma transacción que deja registrada la intención y se procesan después de confirmarla.

## Implementación y comprobaciones

1. **Billetera entre dispositivos.** Crear API, sesiones, roles, migraciones y libro. Adaptar las pantallas al servidor. La etapa se completa cuando una cuenta reclama una compra asistida de $12.000 en A, abre desde otro dispositivo y conserva 1 sello y $40 de avance.
2. **Caja y mapa.** Incorporar escaneo y validación, búsqueda asistida, directorio y promociones, canje en B y devolución. Validar el ejemplo anterior en celulares y computadoras distintos. Probar ticket duplicado, límite exacto de 24 horas, reclamo pendiente por caída del verificador, dos cajas compitiendo por el mismo saldo y repetición de la devolución.
3. **Cierre y piloto operativo.** Generar estados por comercio, conciliarlos contra el libro y simular cobros, pagos y reintentos. Comprobar el caso del 31, un cierre concurrente con un canje, una devolución posterior al cierre y un pago confirmado dos veces. Medir qué proporción de tickets reales se acredita sin volver a cargar el monto, tiempo de atención y diferencias de conciliación.

Para el despliegue, servir la web por HTTPS y la API bajo el mismo origen, con secretos y conexión a PostgreSQL accesibles solo en el servidor. Usar ambientes separados para prueba y piloto, migraciones compatibles con la versión anterior y copias de seguridad con restauración ensayada. El historial debe permitir rastrear una incidencia por referencia de operación sin volcar datos fiscales personales o códigos de canje en los logs. Si falla un proveedor, se mantiene visible el último estado confirmado y el trabajo pendiente. El primer ensayo de restauración debe reconstruir tanto los saldos como los estados de cuenta del ejemplo de dos comercios.
