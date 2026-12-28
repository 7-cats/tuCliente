# tuCliente · Prueba con celulares

Usá una Wi-Fi de confianza, sin aislamiento entre equipos. La PC que corre el servidor tiene que mantenerse encendida y conectada. Usá datos inventados. La prueba usa HTTP local, las claves funcionan como contraseñas y los importes son ficticios. No se hacen cobros ni transferencias.

## Preparar los teléfonos

Abrí en la PC el archivo privado `.tucliente-piloto/feria/Accesos.html` desde la raíz del repo. Escaneá las tarjetas privadas de caja, responsable y organización en sus teléfonos. Para probar como visitante alcanza con escanear el cartel público. Podés usar distintos perfiles de navegador para separar cuentas. Las pestañas normales de un mismo navegador comparten sesión. Para cambiar de cuenta, tocá Salir y escaneá el nuevo acceso. Las sesiones iniciadas con clave duran 24 horas. Conservá las claves en privado, incluso después de salir.

| Cuenta | Qué puede hacer |
| --- | --- |
| Visitante | Anunciarse en un puesto, ver su billetera y movimientos, aprobar o rechazar sus operaciones. |
| Caja | Ver solo la fila de su puesto, proponer un importe, aplicar sellos o pedir una promoción, cancelar y consultar resultados recientes. |
| Responsable | Operar su caja, editar su promoción y ver los totales de su puesto para la edición actual. |
| Organización | Ver datos agregados, imprimir los QR públicos, ajustar el aporte, pausar puestos, cerrar y abrir ediciones y descargar el CSV. |

## Billetera sin registro

El cartel público abre la pantalla del puesto. El visitante elige **Comprar y sumar sellos** o **Usar sellos**. También puede pedir directamente la promoción si le alcanza. Si todavía no completó un sello, ve cuánto crédito le falta. Consultar la billetera o cerrar la pantalla deja la fila intacta. Desde la portada también se puede elegir **Continuar sin cuenta** y seleccionar el puesto en el plano.

Al elegir una operación aparece el mismo número de turno en ambos celulares. La caja ve «Invitado» o el nombre registrado, la opción elegida y los sellos completos disponibles. Para sumar, solo carga el importe. Para canjear, acuerdan la cantidad de sellos o una promoción. El visitante revisa el total y confirma en su celular. Puede cancelar o rechazar y volver a elegir. Si ya hay un turno activo, volver a escanear recupera ese turno. La caja debe verificar el número antes de cobrar.

## Avisos de caja

En Caja o Responsable, tocá **Activar sonido** y comprobá que se escuchen dos notas. El botón pasa a **Sonido activo** y permite silenciar. Repetilo si recargás la página. Mantené la pestaña visible y el celular desbloqueado. Revisá volumen, modo silencio y permisos del navegador en cada equipo.

Se muestra un aviso visual y, si se activó el sonido, se emite un timbre por tanda de turnos nuevos y una vibración breve en equipos compatibles. Una actualización de pantalla, los turnos anteriores y las aprobaciones no repiten el aviso. La fila sigue disponible si el audio falla. Al reconectar, revisala antes de seguir cobrando. La app no envía notificaciones en segundo plano.

Los saldos y movimientos quedan en el servidor. La cookie privada del navegador identifica la billetera. Se configura por 400 días y se renueva al volver después de un día. El navegador puede eliminarla antes. Siempre abrí los QR en el mismo navegador y con la misma dirección del sitio. Un navegador integrado en otra app puede usar cookies distintas. Evitá el modo incógnito y los equipos compartidos. Si se borra o vence la cookie antes del registro, no hay forma de recuperar la billetera desde el teléfono. El equipo de soporte no debe pedir la cookie.

Para conservar los sellos al cambiar de equipo, elegí **Guardar mi billetera**, ingresá nombre y DNI ficticios, guardá tu clave y confirmá. Se mantiene la misma billetera, incluido el crédito que todavía no completó un sello. La cookie anterior deja de ser válida. Podés ingresar con la clave desde otro navegador. El DNI solo no habilita el acceso. Si ya tenés otra cuenta, iniciar sesión en ella no fusiona los saldos. Al salir volvés al invitado de ese navegador si sigue disponible.

## Recorrido de cinco minutos

1. Abrí Caja 01 y Responsable 02 en dos celulares. Usá otro celular con un navegador limpio para el visitante. Con dos celulares, cambiá de cuenta en el segundo cuando termine la primera compra. Abrí Organización en la PC haciendo clic en su tarjeta.
2. Activá el sonido en ambos puestos. Escaneá el QR público de Tierra Roja. Verificá que la caja siga vacía. Tocá **Comprar y sumar sellos** y cotejá el número de turno al escuchar el aviso. La caja carga $30.000, pide confirmación y el visitante confirma. Con el aporte de ensayo del 5% y la comisión del 10% del aporte, quedan dos sellos completos y $350 de avance.
3. Cerrá la pestaña y escaneá el QR de Nudo Sur con el mismo navegador. Tocá **Usar sellos**. En caja, cargá $1.000 y elegí un sello. El visitante revisa y aprueba. La caja debe ver el turno confirmado por $500. El sistema suma automáticamente $22,50 por los $500 que se pagan en dinero. Si los sellos cubren toda la compra, el crédito nuevo es cero. La billetera conserva un sello y $372,50 de avance en este ejemplo. El dinero se cobra por fuera de la aplicación.
4. En una edición inicialmente vacía, Organización verá $1.500 a pagar por Tierra Roja, $475 a cobrar por Nudo Sur y $152,50 de comisión bruta de Seven Cats. La variación de billeteras es $872,50. El cierre de edición es operativo y no ejecuta la liquidación bancaria mensual.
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

La base PGlite persistente, las tarjetas y las claves iniciales viven en `.tucliente-piloto/feria`, excluida de Git. No compartas ese directorio. El proceso usa el esquema, la autenticación y el registro de compras y canjes del piloto con datos separados. Ignora PILOT_DATABASE_URL. Los números de turno sirven como referencias internas de ensayo. No se validan comprobantes fiscales en este recorrido. Para abrirlo al público siguen pendientes HTTPS, recuperación y revocación de accesos individuales, controles antifraude, respaldo probado, condiciones del programa y conciliación de dinero real.

## Verificación

- `npm test` incluye permisos, intentos simultáneos, 15 puestos y persistencia al reabrir una base temporal.
- `node --test feria/modelo.test.mjs` verifica las reglas de la maqueta.
- `python feria/ensayo.py` usa Playwright con Chrome y navegadores independientes en una base efímera. Para guardar capturas de las dos pantallas, indicá un directorio de salida en la variable de entorno `FERIA_VISTAS`.
- `python feria/carteles.py http://192.168.1.21:4186/ --piloto` requiere el servidor en esa dirección. Verifica los 15 QR, produce un PDF en outputs del espacio de trabajo y cierra la sesión de prueba.
