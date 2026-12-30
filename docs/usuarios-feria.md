# Cuentas e ingreso a la feria

En la portada, escribí tu **usuario o correo electrónico** y tu **contraseña**. Al tocar **Ingresar** se abre la pantalla que corresponde a tu cuenta. El servidor determina el rol y el puesto. El registro público solo crea cuentas de visitantes.

| Cuenta | Usuario para ingresar | Acceso |
| --- | --- | --- |
| Seven Cats | `superadmin` | Información de toda la red y gestión de planes |
| Organización | `organizacion` | Operación del evento y carteles públicos |
| Responsable | `p01r` a `p15r` | Caja y Administración del puesto correspondiente |
| Caja | `p01c` a `p15c` | Atención de la fila y cobro en su puesto |
| Cliente | Usuario elegido o correo | Billetera personal, sellos, compras y canjes |

## Primer ingreso del equipo

1. Recibí **tu tarjeta privada individual** por un canal seguro. Abrí su enlace o tocá **Puestos y accesos anteriores** e ingresá el código. El QR público del mostrador es para los visitantes.
2. Revisá el rol y el puesto. Tocá **Crear contraseña** o abrí **Mi cuenta**. Anotá el usuario que aparece. Es fijo para cada puesto y rol.
3. Elegí una contraseña de 10 a 128 caracteres y confirmala. Al guardarla, se desactiva la tarjeta y se cierran las demás sesiones de esa cuenta. Hasta que completes este paso la tarjeta permite ingresar y no vence por tiempo.
4. Probá **Salir** y volvé a entrar desde la portada con tu usuario y contraseña. Las sesiones duran 24 horas. Para cambiar la contraseña desde **Mi cuenta**, ingresá la actual y confirmá la nueva.

El piloto mantiene una cuenta de caja y una de responsable por puesto. Cada una se entrega a su titular. Si cambia el titular o pierde el acceso, un operador autorizado puede [emitir una nueva tarjeta para esa cuenta](rotar-responsable.md). El proceso revoca las sesiones, la contraseña y el código anterior. No hace falta volver a crear el puesto.

## Clientes que ya tienen sellos

- **Como invitado**, escaneá el cartel y usá la billetera sin registrarte. Para poder entrar desde otro dispositivo, tocá **Crear una cuenta** en ese mismo navegador. Conservás la identidad de la billetera, el saldo parcial, los sellos, el historial y los turnos. Entrar en una cuenta distinta mantiene ambas billeteras separadas.
- **Con correo y contraseña**, podés seguir ingresando como hasta ahora. Si preferís un usuario corto, agregalo en **Mi cuenta** e ingresá tu contraseña actual. Para conservar la contraseña, dejá vacíos los dos campos de la nueva. Podés modificar o borrar el usuario opcional mientras conserves el correo.
- **Con Google**, si la instalación lo tiene habilitado, podés entrar y crear una contraseña en **Mi cuenta**. También podés elegir un usuario. Conservás el acceso con Google.
- **Con código anterior de visitante**, entrá por **Puestos y accesos anteriores** y elegí **Actualizar acceso** en la billetera.

El usuario admite de 3 a 32 caracteres. Empieza por una letra y acepta letras de la A a la Z, números, punto, guion y guion bajo. Las mayúsculas y minúsculas identifican al mismo usuario. Para una cuenta creada solo con usuario, ese nombre es fijo. Las contraseñas distinguen mayúsculas, minúsculas y espacios.

**Guardá tus datos de acceso.** El piloto todavía no ofrece recuperación de contraseña por correo para clientes. Si registraste una cuenta solo con usuario y olvidás la contraseña, no vas a poder volver a ingresar con ese usuario. El DNI por sí solo no habilita el acceso.

## Instalación y continuidad

La feria usa PostgreSQL en Docker y PGlite en el ensayo local. El inicio actualiza el esquema de forma transaccional. `piloto.cuentas` conserva la identidad, los permisos y el puesto. `piloto.feria_cuentas` guarda los métodos de ingreso de cada cuenta, con nombre de usuario único y contraseña protegida con scrypt y una sal aleatoria individual. Las sesiones se guardan en `piloto.sesiones`. La migración conserva los datos y los métodos de ingreso existentes.

Antes de desplegar, respaldá la base y la configuración privada juntas. Conservá `staff_hashes` y los archivos privados de activación. El servidor coteja esos hashes al arrancar. Una tarjeta ya activada no permite acceder con esta versión, aunque se conserve su archivo. Para las instalaciones que tienen solo 31 accesos hace falta el [alta de Superadmin](superadmin-feria.md#instalación-existente) antes de crear su contraseña.

**Reversión y copias.** Evitá volver a una versión que desconozca las contraseñas del equipo. Esa versión podría volver a aceptar tarjetas desactivadas o dejar afuera a clientes que usan solo un nombre de usuario. Restaurar una copia anterior también puede revertir activaciones o cambios de contraseña. Mantené el acceso restringido hasta comprobar la versión, la configuración y el estado de cada acceso afectado. Si hay dudas, renová las tarjetas correspondientes.
