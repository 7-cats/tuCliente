# Acceso de Seven Cats a la feria

**Superadmin** es una cuenta independiente para consultar la red completa y gestionar sus planes. **Organización** conserva su credencial para operar el evento. Los responsables acceden al reporte y la cuenta corriente de su propio puesto. En **Cobros**, Seven Cats controla las altas, transferencias, reclamos y renovaciones de toda la red. Consultá la [guía de cobranzas](cobros-membresias.md). Nunca entregues la tarjeta de Seven Cats a la organización ni al equipo de caja.

En el primer ingreso, abrí la tarjeta interna y elegí **Crear contraseña**. El usuario es `superadmin`. Después usá **Ingresar** en la portada. La tarjeta queda deshabilitada. Consultá la [guía de cuentas](usuarios-feria.md) y el [procedimiento de recuperación](rotar-responsable.md).

## Ensayo local

Al ejecutar `npm run feria`, el piloto agrega una sola vez la cuenta interna al archivo privado de cuentas. Conserva las credenciales existentes y genera dos archivos locales en `.tucliente-piloto/feria/`.

- `Accesos.html` contiene los 31 accesos operativos y los dos visitantes de prueba.
- `Superadmin.html` contiene únicamente el acceso de Seven Cats.

Ingresá en un perfil de navegador distinto al que usás para caja. Comprobá que ves los 15 puestos y que podés consultar el detalle de cada uno. La tarjeta contiene una credencial. No publiques el archivo ni el enlace.

## Instalación nueva

El comando de preparación de la [guía de despliegue](despliegue-feria.md) genera ambos archivos en el directorio privado de configuración. `Accesos.html` contiene las 31 tarjetas de trabajo de la feria. `Superadmin.html` queda reservado para Seven Cats. Solo los hashes se montan en la API. Guardá una copia privada de la configuración fuera del servidor.

## Instalación existente

La actualización admite los 31 accesos anteriores. Ninguna de esas claves obtiene el rol interno. No vuelvas a ejecutar la preparación inicial para crear la cuenta adicional.

Después de publicar la versión compatible, el operador autorizado puede habilitarla una sola vez. Se requiere la instalación estándar en Linux con el usuario del servicio, Python 3, Docker `rootless`, base activa `tucliente` y el directorio privado `~/feria/config`. Si la feria usa una base restaurada u otra configuración, la herramienta se detiene. Antes de empezar, respaldá conjuntamente la configuración y la base. Evitá solapar el alta con una publicación, una restauración o una rotación de claves.

Desde la revisión activa y con la cuenta de servicio, ejecutá lo siguiente.

```sh
cd "$HOME/feria/releases/$(cat "$HOME/feria/actual")"
python3 -B deploy/provisionar_superadmin.py
FERIA_ROOT="$HOME/feria" bash deploy/operar.sh comprobar
```

La herramienta verifica la revisión, el dominio, los montajes y los accesos anteriores. Inserta una cuenta nueva, conserva las demás y actualiza `staff_hashes` sin cambiar su inodo. No necesita reiniciar la API. El archivo privado `~/feria/config/Superadmin.html` contiene el enlace de ingreso y la clave. Abrilo en un equipo autorizado mediante el canal privado del operador. No copies el contenido en logs, tickets ni chats.

Verificá en dos perfiles diferentes el acceso interno y la continuidad de Organización. Realizá una copia privada actualizada de la configuración y la base. Una revisión anterior a este cambio espera 31 accesos y puede rechazar la base con 32. Si se requiere volver atrás, usá una versión compatible con la nueva cuenta.

## Recuperación de un alta interrumpida

El alta y la rotación de responsables comparten el bloqueo de publicación y el registro temporal `~/feria/config/.rotacion.json`. Ese archivo contiene secretos. No lo imprimas, edites ni borres. Si hubo una interrupción **durante el alta del Superadmin**, corregí primero el problema de conectividad, espacio o permisos y ejecutá desde la misma revisión lo siguiente.

```sh
python3 -B deploy/provisionar_superadmin.py --reanudar
```

El comando verifica la cuenta ya creada o completa el alta pendiente con la misma clave. Si el proceso pendiente era una [rotación de responsable](rotar-responsable.md), usá la herramienta correspondiente. Si los estados de la base y la configuración difieren de lo previsto, detené la intervención y consultá al operador antes de reiniciar o publicar.
