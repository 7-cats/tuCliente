# tuCliente · by Seven Cats

## Feria de artesanos · 15 puestos

**Para desplegar**, seguí la [guía del operador](docs/despliegue-feria.md) desde la revisión aprobada de `producto/definicion-inicial`. Incluye instalación, actualización de la base, HTTPS, verificación y vuelta atrás. La feria usa Docker Compose y PostgreSQL. Un push a `main` publica automáticamente la demo estática anterior.

**Para probar por Wi-Fi**, ejecutá `npm ci` y `npm run feria` con Node 22. El visitante escanea el QR, elige cuántos sellos usar y envía el turno. Caja recibe el descuento, carga el total original y espera la aprobación. La parte pagada en dinero suma crédito automáticamente. Todas las operaciones son simuladas.

[Guía de celulares](feria/PILOTO.md) · [Recorrido de cliente y caja para descargar](docs/tuCliente-dos-pantallas.html) · [Verificación](docs/verificacion-feria.md) · [Carga](docs/carga-feria.md) · [Copias y restauración](deploy/backup/README.md)

## Otras versiones de tuCliente

Plataforma de **fidelización de clientes para cualquier comercio**. Los clientes juntan **sellos** según las reglas de cada comercio, los canjean por premios y, gracias a la **red de intercambio**, pueden usar los sellos de un comercio en otro de un rubro distinto.

El **piloto multicomercio** tiene sesiones de cliente, caja, responsable de local y administración de Seven Cats. Las cuatro usan los mismos movimientos en el servidor. Hay versiones web, [Android e iOS](docs/app-movil.md). La demo v0.1 funciona aparte con datos en el navegador.

Para la versión multicomercio con sellos de $500, consultar la [primera entrega del piloto](docs/primera-entrega.md), la [definición del producto](docs/producto.md) y el [diseño de arquitectura](docs/arquitectura-multicomercio.md).

Color insignia: **coral** (tuTinta = verde lima, CRM personal = amarillo girasol). Tipografía: **Fredoka** en títulos y **Space Grotesk** en el resto.

## Probar el portal del local y la billetera

Desde la raíz del repositorio, con Node.js 22 o posterior:

```sh
npm ci
npm run piloto:preparar
npm run piloto
```

La preparación se hace una vez. Muestra las claves privadas individuales de las cajas y los clientes. Guardalas en ese momento. En caja se pide el DNI del cliente. La clave privada sirve para ingresar a su billetera.

La preparación también emite la clave de **Seven Cats**. Si ya hay un piloto anterior sin administrador, ejecutá una vez `npm run piloto:admin`, guardá la clave y reiniciá el servidor. La configuración adicional se guarda en `admin.json` junto a `cuentas.json`, con el hash de la clave. Al migrar conservá ambos archivos y la base.

1. Abrí [el piloto local](http://127.0.0.1:4174) con la clave de **Caja Bruma**.
2. Abrí la misma dirección en otro perfil de navegador o en una ventana privada e ingresá con la clave de **Luz Díaz**. Su DNI de prueba es **32123456**.
3. En caja, buscá a Luz por DNI, con o sin puntos. También podés elegir **Buscar por nombre** y escribir **luz diaz**. A continuación, cargá el número del ticket, copiá su fecha y hora de emisión e ingresá **12.000** como importe pagado en dinero. Confirmá **Acreditar $540**.
4. Con la billetera inicialmente vacía, en unos segundos Luz ve **1 sello de $500 y $40 de avance**. En ambos historiales aparece la misma referencia. La cuenta de Librería Ombú permite probar otra compra para la misma billetera.

Si buscás un DNI válido que todavía no tiene cuenta, la caja ofrece **Registrar cliente**. Completá nombre y apellido y elegí **Dar de alta y continuar**. La cuenta queda seleccionada para la compra. Abrí **Entregar clave de la billetera** para que el cliente guarde su clave antes de atender a otra persona. Todas las cajas comparten el mismo registro de DNI.

Las dos cajas de ejemplo tienen acceso a **Promociones**. El responsable puede publicar un beneficio con precio en sellos enteros, agregar condiciones, editarlo o pausarlo. La billetera dibuja cada sello completo, muestra el avance al próximo y lista las promociones publicadas de la red con el comercio y los sellos necesarios.

## Probar un canje entre comercios

Con el crédito de la compra anterior en Café Bruma, abrí una sesión de **Caja Ombú** y dejá abierta la billetera de Luz en otro navegador.

- **Desde el local.** En **Canjes → Pedir por DNI**, buscá a Luz, elegí un descuento de un sello, indicá el ticket y cargá **6.000** como total antes del descuento. El cliente ve el local, el ticket y el importe en su billetera y elige **Aprobar 1 sello** o **Rechazar**. Cuando la caja ve **Confirmado**, aplica $500 al ticket. Luz paga $5.500 en dinero y le quedan $40 de crédito. Si pide sumar por esa compra, la caja acredita $247,50 sobre lo pagado en dinero.
- **Desde la billetera.** Con sellos disponibles, el cliente elige **Usar sellos como descuento** y el comercio, o selecciona **Canjear promoción** en una oferta. Al autorizar obtiene un código para ese local. En **Canjes → Recibir código**, la caja lo verifica, revisa el beneficio, ingresa el ticket y confirma. Para promociones se usa el precio en sellos publicado por el comercio.

Los dos recorridos vencen a los cinco minutos. La solicitud deja el saldo disponible hasta que ambas partes intervienen. Cada canje confirmado descuenta el importe de la billetera y registra $500 por sello a favor del comercio receptor para la liquidación. La billetera abierta y el panel de caja consultan el estado automáticamente. Si el cliente se queda sin señal, puede volver a abrir su billetera para consultar el resultado.

Para probar en otra computadora o celular de la misma red, iniciá el servidor con `$env:HOST = '0.0.0.0'` en PowerShell antes de ejecutar `npm run piloto`. Desde ambos dispositivos abrí `http://IP-DE-LA-PC:4174`, usando la IPv4 de la PC que corre el servidor. El firewall debe permitir ese puerto en la red privada. Para un servidor con participantes reales, usá HTTPS en el proxy y `PILOTO_HTTPS=1` para la cookie de sesión.

Por defecto corre una instancia de PostgreSQL embebido (PGlite) y los datos persisten en `.tucliente-piloto/`. Para cambiar de directorio, configurá `PILOTO_DIRECTORIO` tanto al preparar como al arrancar. Con `PILOT_DATABASE_URL` el servidor usa PostgreSQL externo y crea el esquema `piloto`. Conservá la configuración privada de cuentas asociada a esa base. El backend decide el local y los permisos de cada sesión.

Para preparar un piloto nuevo con participantes propios, pasá un archivo local a `npm run piloto:preparar -- participantes.json`. Por ejemplo:

```json
{
  "locales": [{ "id": "centro", "nombre": "Local Centro", "punto": 1 }],
  "cuentas": [
    { "id": "caja-centro", "nombre": "Caja Centro", "local": "centro", "gestionaPromociones": true },
    { "id": "ana", "nombre": "Ana Pérez", "dni": "30123456" }
  ]
}
```

Si el piloto ya tenía clientes con número de socio, agregá su DNI verificado al campo `dni` de cada cliente en el archivo privado `cuentas.json` y reiniciá el servidor. Conservá su `id` y su `hash` para mantener los accesos, los tickets y los saldos. Mientras falte el DNI, el cliente puede consultar su billetera y queda pendiente su identificación para nuevas cargas en caja.

En las cuentas iniciales, `gestionaPromociones: true` identifica al responsable del local. Tiene permisos de promociones, métricas y liquidaciones además de las operaciones de caja. Las altas posteriores quedan en la base. El identificador interno `admin` se reserva para Seven Cats.

## Operar el piloto

| Acceso | Recorridos |
|---|---|
| Seven Cats | En **Comercios**, crear o editar la ficha, el CUIT, la dirección, el horario y las coordenadas. Crear accesos de caja o responsable, entregar la clave al titular y configurar promociones. La pausa de un local o la deshabilitación de una caja revoca sus sesiones y cancela sus pedidos y QR vigentes. **Actividad** muestra los últimos 50 cambios. |
| Caja | En **Código QR**, cargar la referencia y elegir sumar crédito o pedir un canje. La caja ve cuándo se confirma. Para un canje iniciado por el cliente, en **Canjes → Recibir código** puede leer la foto del QR o teclear el código. En **Devoluciones**, buscar el ticket, elegir el canje y confirmar el reintegro. |
| Cliente | En **Sumar con QR**, tomar una foto del código, elegir una imagen o pegar el enlace. El QR de caja abre el resumen y pide confirmación. **Mapa** permite buscar por rubro, dirección, nombre o promoción. El listado sigue disponible si falla la cartografía. |
| Responsable | En **Métricas**, comparar 7, 30 o 90 días con la ventana anterior. Las ventas consideran solo dinero acreditado. Un cliente recurrente tiene movimientos en dos días distintos. Las primeras visitas con canje cuentan el primer ticket registrado en el local cuando hubo una acreditación previa en otro comercio. El panel permite descargar la serie diaria. |

El QR de una factura electrónica A, B o C en pesos identifica al emisor y al local por CUIT y punto de venta. Configurá ambos en la ficha. La billetera lee el importe y la fecha y pide la hora. El QR fiscal requiere comprobación manual contra la venta. En **Reclamos**, la caja verifica la hora, el cliente y el pago en dinero, acredita o informa el motivo de rechazo. La administración puede seguir el estado. El servidor acepta un solo crédito por local, tipo, punto y número aunque se intente por varios canales. El plazo de 24 horas se comprueba al presentar el reclamo. La acreditación determina el mes contable. [Formato fiscal de ARCA](https://arca.gob.ar/fe/qr/documentos/QRespecificaciones.pdf)

En **Cierres**, Seven Cats consulta el período corriente o emite el de un mes ya terminado con movimientos. Cada local paga sus aportes y devoluciones menos los canjes recibidos. Si el resultado es negativo, cobra la diferencia. Cada referencia de transferencia simulada concilia una vez el neto exacto de ese comercio. El responsable ve su extracto en **Liquidación** y puede exportarlo como CSV. Un reintegro posterior se registra en el período abierto. El panel distingue comisión, variación de billeteras y fondos de terceros conciliados. El piloto usa conciliación simulada y revisión de facturas en caja.

## Ensayo de cierre entre dos comercios

Ejecutá `npm run ensayo:cierre` para probar dos compras en Bruma, el canje de cuatro sellos en Ombú y la liquidación neta. El ensayo abre una base en memoria y consulta un proveedor ficticio. Para generar el informe interactivo con los casos de validación, usá `npm run ensayo:cierre -- informe.html` con un archivo nuevo. El [diseño de conciliación](docs/conciliacion-transferencias.md) detalla la imputación automática y los pasos pendientes para operar con un proveedor real.

## Cómo correr la demo v0.1

```bash
npm install
npm run dev        # http://localhost:5173
npm test           # tests del dominio (reglas, canjes, intercambios, promos)
npm run build      # build estático en dist/ (se puede subir a Vercel/Netlify/GH Pages)
```

La demo arranca con 3 comercios de ejemplo (Café Bruma, Librería Ombú, Tienda Alba), 12 clientes y unos 90 días de historial. El botón **Reiniciar demo** vuelve a los datos de ejemplo.

## Qué incluye

**Modo Comercio** (se elige el comercio activo arriba a la izquierda)

| Pantalla | Qué hace |
|---|---|
| Inicio | KPIs de los últimos 30 días, ventas por semana, mejores clientes y últimas compras. |
| Registrar compra | Busca un cliente por nombre, teléfono o DNI, o lo da de alta. Muestra **en vivo** cuántos sellos suma y por qué regla. Si el cliente ya existe en otro comercio de la red, se adhiere con un click. |
| Clientes / ficha | Historial de compras, movimientos de sellos (libro mayor), canjes y promos recibidas. Permite anular compras, ajustar sellos con motivo y canjear premios. |
| Premios y canjes | Alta de premios: % o $ de descuento, producto gratis, stock, vencimiento y compra mínima. Validación de códigos de canje. |
| Promociones | Mensajes con variables (`{nombre}`, `{sellos}`, `{comercio}`) y segmentos: todos, cerca de un premio, inactivos, mejores clientes, con N+ sellos. Por WhatsApp abre cada chat con el mensaje ya escrito (`wa.me`). |
| Reglas de sellos | Monto mínimo, cada $X, por visita y bonus por día de la semana. Las reglas se acumulan, hay tope opcional por compra y un simulador. |
| Red de intercambio | Proponer, aceptar o rechazar, pausar y reactivar acuerdos con otros comercios. Cada acuerdo define la tasa (p. ej. 2 sellos del Café = 1 de la Librería), si es bidireccional y el tope mensual por cliente. |

**Modo Cliente** (billetera): tarjetas de sellos por comercio, premios con progreso, canje con código, conversión de sellos entre comercios, mensajes y actividad reciente.

## Modelo de dominio

```
Customer (identidad GLOBAL: tel / DNI / email)
   └── Membership ──► Business ──► StampRule[]   (cómo se ganan sellos)
                          ├──────► Reward[]      (en qué se gastan)
                          └──────► ExchangeAgreement (red con otros comercios)

Purchase ──► StampTransaction (earn)
Redemption ──► StampTransaction (redeem)
Intercambio ──► StampTransaction (exchange_out en A) + (exchange_in en B)
```

Decisiones clave:

- **El saldo no se guarda: se calcula** sumando el libro mayor (`StampTransaction`). Todo movimiento queda auditado y se puede revertir (anular compra, cancelar canje).
- **El cliente es global**: cada comercio se vincula con él mediante una `Membership`. Esto es lo que permite la red de intercambio.
- **Las reglas son datos, no código**: cada comercio configura las suyas sin deploy.
- Un acuerdo de intercambio lo **propone** un comercio y lo **acepta** el otro. Mientras no esté activo, no se puede usar.

## Estructura

```
src/
  domain/      ← lógica de negocio pura (sin React), con tests
    types.ts     modelo
    rules.ts     motor de reglas de sellos
    queries.ts   lecturas: saldos, segmentos, rutas de intercambio
    services.ts  casos de uso: compras, canjes, promos, acuerdos, intercambios
  data/
    store.tsx    estado + persistencia (localStorage) ← reemplazable por API
    seed.ts      datos de demo (generados con los mismos servicios)
  styles/
    tokens.css   colores y tipografía (único lugar para alinear con tuTinta y el CRM)
  components/  UI compartida
  pages/       merchant/* y customer/*
```

## Deploy automático

La demo está publicada en https://tucliente.sevencats.com.ar.
Cada push a `main` ejecuta `.github/workflows/deploy-production.yml`: instala dependencias con Node 22, corre los tests, compila y publica `dist/`. También se puede ejecutar manualmente desde **Actions → Deploy production → Run workflow** sobre `main`.

El runner dedicado `tucliente-production` corre como servicio de sistema en la Raspberry Pi. No ejecuta pull requests. No requiere abrir SSH a Internet ni guardar credenciales de despliegue en el repositorio. Solo personas de confianza deben tener permiso para modificar `main` o sus workflows: el runner tiene acceso al servidor de producción.

`scripts/deploy-production.sh` serializa publicaciones, conserva la versión anterior fuera del directorio público y la restaura si falla la verificación. Comprueba el origen, HTTPS, la revisión publicada y los archivos JS/CSS. Los backups están en `/home/tomas/dockers/tucliente/backups/`; se conservan hasta una limpieza manual revisada. Un fallo de tests o build deja el sitio anterior intacto. No se reinician los proxies compartidos.

Este despliegue sigue siendo una demo con datos locales al navegador; no agrega backend, cuentas ni sincronización entre dispositivos.

## Próximos pasos sugeridos

1. **Backend**: Supabase (Postgres + Auth + RLS). Los servicios de `domain/` pasan casi tal cual a funciones RPC o edge functions. El libro mayor queda como tabla de solo inserción.
2. **Auth**: los comercios entran con email y pueden tener varios usuarios (caja y dueño); los clientes, con OTP por teléfono.
3. **WhatsApp Business API** para enviar promos de forma automática, y QR del cliente para identificarlo en caja.
4. **Vencimiento de sellos**, cumpleaños automáticos y reglas por categoría de producto.
5. **Liquidación entre comercios**: hoy el intercambio es 1 a 1 en sellos; más adelante se puede valorizar el sello y compensar entre comercios.
6. Alinear `tokens.css` con los tokens exactos de tuTinta y el CRM.
