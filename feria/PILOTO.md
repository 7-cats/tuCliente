# tuCliente · Prueba con celulares

Usá una Wi-Fi de confianza, sin aislamiento entre equipos. La PC que corre el servidor tiene que mantenerse encendida y conectada. Usá datos inventados. La prueba usa HTTP local, las claves funcionan como contraseñas y los importes son ficticios. No se hacen cobros ni transferencias.

## Preparar los teléfonos

Abrí en la PC el archivo privado `.tucliente-piloto/feria/Accesos.html` desde la raíz del repo. En el primer ingreso, escaneá la tarjeta privada del rol correspondiente y tocá **Crear contraseña** en el teléfono. Al guardarla, esa tarjeta deja de funcionar. Para entrar de nuevo, usá el [usuario de tu rol y tu contraseña](../docs/usuarios-feria.md). Para probar como visitante alcanza con escanear el cartel público. Podés usar distintos perfiles de navegador para separar cuentas. Las pestañas normales de un mismo navegador comparten sesión. Para cambiar de cuenta, tocá **Salir** e ingresá con la otra cuenta. Las sesiones duran 24 horas.

| Cuenta | Qué puede hacer |
| --- | --- |
| Visitante | Anunciarse en un puesto, ver su billetera y movimientos, aprobar o rechazar sus operaciones. |
| Caja | Ver la fila de su puesto y el descuento elegido por el visitante, cargar el importe, pedir confirmación, cancelar y consultar resultados recientes. |
| Responsable | Alternar entre Caja y Administración para consultar el reporte mensual de su comercio y gestionar sus promociones. |
| Organización | Consultar actividad del evento, imprimir los QR públicos, ajustar el aporte, pausar puestos y cerrar y abrir ediciones. |
| Superadmin | Consultar todos los puestos, comparar promociones, gestionar planes, revisar liquidaciones y descargar el CSV. [Tarjeta interna de Seven Cats](../docs/superadmin-feria.md). |

## Beneficios de cada puesto

En **Beneficios del puesto**, el responsable puede tocar **Agregar beneficio**, escribir el nombre, elegir el precio de 1 a 50 sellos y subir una foto opcional. **Guardar beneficio** lo publica si está marcado **Publicado en el catálogo**. Puede editarlo para pausarlo, volver a ofrecerlo, cambiar la foto o quitarla. Hay espacio para 20 beneficios por puesto contando los pausados. Antes de modificar el catálogo hay que terminar los turnos del puesto.

El teléfono prepara una copia de la imagen con hasta 800 píxeles de lado y 180 KiB. Si el navegador no puede abrirla, probá con JPG, PNG o WebP de hasta 16 MB. La feria guarda la copia procesada en la base, sin los metadatos de la foto original.

El visitante puede tocar el beneficio en el catálogo o elegirlo desde el puesto con el selector de sellos en cero. Cada turno admite un beneficio. Caja recibe su nombre y precio, y el visitante confirma el canje. Al editar un beneficio, los canjes ya realizados conservan el nombre y el precio de ese momento.

## Billetera sin registro

**Mis sellos** muestra el total disponible junto al título, sin paginación. La ilustración muestra hasta cinco sellos y la barra indica cuánto crédito parcial llevás para el próximo. Por ejemplo, con $2.700 tenés 5 sellos y $200 de avance.

Si ya estás en tu billetera, tocá **Estoy en un puesto**, permití el acceso a la cámara y apuntá al QR del cartel o de la pantalla de caja. El lector reconoce el puesto y abre **Tu compra** en esa misma billetera. El precio lo carga el comercio. La cámara se apaga al detectar el cartel, cerrar el lector, cambiar de pestaña o elegir la lista. Las imágenes se procesan en el dispositivo.

Usá la dirección HTTPS de la feria para probar la cámara desde el celular. Si abriste una IP local por HTTP, no hay cámara disponible o preferís evitar el permiso, tocá **Elegir puesto manualmente**. También podés elegir el puesto en el plano. Antes de enviar, comprobá el nombre del puesto.

El cartel público abre **Tu compra**. El visitante puede dejar la cantidad de sellos en cero o elegir cuántos usar y ver el descuento. Si todavía no tiene sellos, puede enviar su compra igual. La opción **Enviar a caja** abre el turno. Consultar la billetera o cerrar la pantalla antes de enviar deja la fila intacta. Desde la portada también se puede elegir **Continuar sin cuenta** y seleccionar el puesto en el plano.

El mismo número de turno aparece en ambos celulares. Caja ve «Invitado» o el nombre registrado, la cantidad elegida y el descuento. Solo ingresa el importe original. Si el descuento supera la compra, el visitante puede tocar **Cambiar cantidad** y luego **Actualizar en caja**. El turno conserva su número, su vencimiento y el importe ingresado en la pantalla de caja. Los cambios no vuelven a disparar el timbre. Si la persona prefiere una promoción, puede pedirla directamente desde la pantalla inicial con el selector en cero. La promoción usa la cantidad fija publicada por el puesto.

El servidor valida la cantidad y el saldo y rechaza cambios hechos por caja. Al pedir confirmación se bloquea la selección y el servidor comprueba que coincida con la última que envió el visitante. Si cambió mientras caja pedía confirmación, se debe revisar la propuesta vigente. Al aprobar se comprueban nuevamente el monto y el saldo. Recién entonces se registran el canje y el crédito sobre la parte pagada en dinero. El visitante puede rechazar y volver a elegir. Si ya hay un turno activo, volver a escanear recupera ese turno. La caja debe verificar el número antes de cobrar.

## Membresía y premios

En **Beneficios de la feria**, tocá **Con mis sellos** para ver lo que ya podés canjear. La imagen muestra el avance y el texto indica cuánto crédito falta, incluso si todavía no completaste otro sello.

Para probar cobranzas con dos dispositivos, elegí un puesto de ensayo en **Superadmin → Cobros**. El alta inmediata pausa sus operaciones hasta cubrir la primera cuota. También podés programarla para el próximo mes. Con la cuenta de responsable entrá en **Administración → Mi membresía** y usá **Informar pago**. En Superadmin verificá el aviso y registrá una transferencia ficticia. Revisá el saldo en ambos dispositivos y la constancia cuando se complete la cuota. Consultá la [guía de cobranzas](../docs/cobros-membresias.md) antes del alta.

El responsable puede pasar de **Caja** a **Administración** para consultar su plan, créditos otorgados y consumidos, promociones aprovechadas y clientes recurrentes. Cada canje confirmado aumenta el cupo disponible del puesto por el resto del mes. Se utiliza primero el cupo del plan. Al cierre, ese cupo vence y los canjes sin reutilizar descuentan la siguiente cuota. Seven Cats gestiona planes y descarga el CSV en **Reportes** con la cuenta Superadmin. El [detalle de las membresías](../docs/membresias-feria.md) explica las cifras. La simulación no genera débitos ni transferencias.

## Avisos de caja

En Caja o Responsable, tocá **Activar sonido** y comprobá que se escuchen dos notas. El botón pasa a **Sonido activo** y permite silenciar. Repetilo si recargás la página. Mantené la pestaña visible y el celular desbloqueado. Revisá volumen, modo silencio y permisos del navegador en cada equipo.

Se muestra un aviso visual y, si se activó el sonido, se emite un timbre por tanda de turnos nuevos y una vibración breve en equipos compatibles. Una actualización de pantalla, los turnos anteriores y las aprobaciones no repiten el aviso. La fila sigue disponible si el audio falla. Al reconectar, revisala antes de seguir cobrando. La app no envía notificaciones en segundo plano.

## Guardar los sellos y volver a entrar

Los saldos y movimientos quedan en el servidor. La cookie privada del navegador identifica la billetera de invitado. Se configura por 400 días y se renueva al volver después de un día. El navegador puede eliminarla antes. Siempre abrí los QR en el mismo navegador y con la misma dirección del sitio. Un navegador integrado en otra app puede usar cookies distintas. Evitá el modo incógnito y los equipos compartidos. Si se borra o vence la cookie antes del registro, no hay forma de recuperar la billetera desde el teléfono. El equipo de soporte no debe pedir la cookie.

1. En **No pierdas tus sellos**, tocá **Crear una cuenta**. Elegí un nombre de usuario o un correo de prueba y una contraseña de 10 a 128 caracteres. Tocá **Crear mi cuenta**. También podés usar Google si está habilitado en el sitio.
2. Conservás los sellos, el avance del próximo sello, los movimientos y el turno en curso. La cookie de invitado anterior deja de funcionar. No hace falta ingresar nombre ni DNI, ni copiar ningún código.
3. Abrí la feria en otro navegador y entrá con el mismo método. Las sesiones duran 24 horas. En **Mi cuenta** podés cambiar la contraseña actual y, si usás correo, agregar un usuario para ingresar. En el piloto todavía no se envían correos de confirmación ni de recuperación. Usá solo datos de prueba y una contraseña que no uses en otro sitio.

Si ya tenés otra cuenta, **Ya tengo cuenta** abre esa billetera por separado. Al salir, volvés al invitado del navegador si todavía está disponible. La aplicación evita cambiar de billetera mientras haya un turno pendiente.

Si creaste la cuenta con correo y contraseña y querés usar Google, ingresá con tu contraseña y elegí **Vincular mi cuenta de Google**. Seleccioná el mismo correo. A partir de ahí funcionan ambos métodos. La coincidencia de correo por sí sola no vincula cuentas.

Si antes recibiste un código de visitante, entrá por **Puestos y accesos anteriores** y elegí **Actualizar acceso** en tu billetera. Al terminar, el código anterior deja de funcionar. El equipo puede activar su contraseña desde **Mi cuenta**.

## Recorrido de cinco minutos

Podés descargar el [recorrido de cliente y caja](../docs/tuCliente-dos-pantallas.html) y abrirlo en un navegador. Incluye ocho pasos y una muestra del timbre. Los QR de las capturas son de ensayo. Para atender, usá los carteles del sitio que vayan a probar.

1. Abrí Caja 01 y Responsable 02 en dos celulares. Usá otro celular con un navegador limpio para el visitante. Con dos celulares, cambiá de cuenta en el segundo cuando termine la primera compra. Abrí Organización en la PC con su usuario y contraseña o, en el primer ingreso, con su tarjeta.
2. Activá el sonido en ambos puestos. Escaneá el QR público de Tierra Roja. Verificá que la caja siga vacía. Tocá **Enviar a caja** y cotejá el número de turno al escuchar el aviso. La caja carga $28.000, pide confirmación y el visitante confirma. Se acredita el 5% íntegro. Quedan dos sellos completos y $400 de avance.
3. Cerrá la pestaña y escaneá el QR de Nudo Sur con el mismo navegador. Desde el celular del visitante, elegí un sello con **+** y tocá **Enviar a caja**. En caja, verificá el descuento de $500 y cargá $1.000. El visitante revisa y aprueba. La caja debe ver el turno confirmado por $500. El sistema suma automáticamente $25 por los $500 que se pagan en dinero. Si los sellos cubren toda la compra, el crédito nuevo es cero. La billetera conserva un sello y $425 de avance en este ejemplo. El dinero se cobra por fuera de la aplicación.
4. Si el mes comenzó sin operaciones y ambos tienen Inicial, en Administración de Nudo Sur habrá 5 créditos otorgados y 100 consumidos. El cupo disponible queda en 1.095 créditos. Con la cuenta Superadmin, en Liquidación mensual se verá una renovación estimada de $10.000 para Tierra Roja y $9.500 para Nudo Sur. Seven Cats suma $10.000 de tarifas entre ambos. La variación de billeteras es $925. El cierre de edición es operativo y no ejecuta la liquidación bancaria mensual.
5. Probá rechazar una operación y comprobar que no cambia el saldo. Cada etapa del turno dura cinco minutos. Una vez vacías las filas, cerrá y abrí otra edición. El saldo continúa. El porcentaje es provisorio y se cambia desde Organización con los turnos resueltos.

Si se corta la señal, esperá la reconexión y verificá el número de turno en ambas pantallas antes de volver a cargar. No hay operación sin conexión. En la caja se muestran hasta cinco resultados recientes. Si no abre la web, revisá que el teléfono esté en la misma Wi-Fi, que no use datos móviles en lugar de Wi-Fi y que la dirección de la PC siga siendo la misma.

## Reiniciar el servidor

Desde la raíz del repo con dependencias instaladas, ejecutá en PowerShell una vez detenido el proceso anterior. Usá la IPv4 de la PC en la Wi-Fi de ensayo.

```powershell
$env:FERIA_HOST = '192.168.1.21'
$env:FERIA_PORT = '4186'
npm run feria
```

El servidor escucha en esa dirección. Sin FERIA_HOST queda en 127.0.0.1. Si cambia la IP, regenerá los carteles desde Organización y volvé a abrir el archivo privado de accesos. Los PDF de la maqueta anterior no sirven para el piloto.

La base PGlite persistente, las tarjetas y las claves iniciales viven en `.tucliente-piloto/feria`, excluida de Git. No compartas ese directorio. El proceso usa el esquema, la autenticación y el registro de compras y canjes del piloto con datos separados. Ignora PILOT_DATABASE_URL. Los números de turno sirven como referencias internas de ensayo. No se validan comprobantes fiscales en este recorrido. Para una prueba pública usá el [despliegue con HTTPS y copias de seguridad](../docs/despliegue-feria.md). Antes de operar con dinero real siguen pendientes la recuperación de cuentas de clientes, los controles antifraude, las condiciones del programa y la conciliación.

## Verificación

- `npm test` incluye permisos, intentos simultáneos, 15 puestos y persistencia al reabrir una base temporal.
- `node --test feria/modelo.test.mjs` verifica las reglas de la maqueta.
- `python feria/ensayo.py` usa Playwright con Chrome y navegadores independientes en una base efímera. Para guardar capturas de las dos pantallas, indicá un directorio de salida en la variable de entorno `FERIA_VISTAS`.
- `python feria/escaner.test.py` prueba la lectura de carteles con video simulado en Chrome, sin encender la cámara física. En el predio, repetí la prueba con los QR definitivos en Android y iPhone.
- `python feria/carteles.py http://192.168.1.21:4186/ --piloto` requiere el servidor en esa dirección. Verifica los 15 QR, produce un PDF en outputs del espacio de trabajo y cierra la sesión de prueba.
