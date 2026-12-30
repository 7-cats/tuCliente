# Recuperar el acceso del personal de la feria

Si todavía conocés la contraseña, podés cambiarla en **Mi cuenta**. Si la
olvidaste o cambió la persona a cargo, un operador autorizado puede invalidar
el acceso y emitir otro código de activación. El usuario conserva su identidad,
rol y puesto. La herramienta no recupera la contraseña anterior, no da de alta
cuentas y no admite clientes.

| Cuenta | Comando para una sola cuenta | Tarjeta privada en `~/feria/config` |
| --- | --- | --- |
| Responsable 01 | `python3 -B deploy/rotar.py 01` o `python3 -B deploy/rotar.py --cuenta p01r` | `Accesos.html` |
| Caja 01 | `python3 -B deploy/rotar.py --cuenta p01c` | `Accesos.html` |
| Organización | `python3 -B deploy/rotar.py --cuenta organizacion` | `Accesos.html` |
| Seven Cats | `python3 -B deploy/rotar.py --cuenta superadmin` | `Superadmin.html` |

Para otros puestos cambiá `01` por su número de dos dígitos hasta `15`. Si
`superadmin` todavía no existe, usá el procedimiento de alta correspondiente.

## Antes de operar

Solo para un operador autorizado en la cuenta de servicio, sin sudo, sin exponer
un endpoint ni delegar Docker. Requiere Linux, Python 3.10+, el contexto Docker
`rootless` local y la instalación estándar en `~/feria` con la tarjeta privada
correspondiente al código vigente.
No modifica permisos de operadores ni envía credenciales.

Publicar esta herramienta deja los accesos intactos. La rotación requiere que
`feria.env` y el contenedor de la API indiquen `PGDATABASE=tucliente`. Si se
activó una base restaurada, la herramienta se detiene antes de escribir.
Conservar la base activa y consultar al operador responsable de la restauración.

Probá primero en una instalación descartable con PostgreSQL 17 y configuración
propia. Verificá por un canal conocido la identidad del solicitante, su rol
y, cuando corresponda, el número de puesto. Respaldá juntos base y configuración
en almacenamiento privado. Evitá solapar la rotación con copias, restauración,
despliegue o cambios manuales. Reservá una ventana sin operaciones de esa cuenta.

## Emitir un código y crear la nueva contraseña

Desde la revisión aprobada, ejecutá las pruebas y el comando de la tabla para la
cuenta elegida. Para el responsable de Tierra Roja (01) la secuencia completa es

```sh
python3 -B -m unittest discover -s deploy -p test_rotar.py
python3 -B deploy/rotar.py 01
FERIA_ROOT="$HOME/feria" bash deploy/operar.sh comprobar
```

PostgreSQL sustituye el hash del código en `piloto.cuentas`, elimina el registro
de inicio de sesión de esa persona en `piloto.feria_cuentas` y revoca sus sesiones
en una transacción. La cuenta debe estar habilitada y coincidir con el rol.
Las solicitudes ya en curso pueden finalizar. La herramienta conserva el inodo
de `staff_hashes` y reemplaza solo la tarjeta elegida por un código textual sin QR.

1. Abrí en privado el archivo indicado. Entregá únicamente el código de esa
   cuenta por un canal verificado. Nunca compartas el HTML completo ni copies
   credenciales a la terminal. Descartá la tarjeta anterior.
2. El titular debe entrar con el código, verificar su rol y abrir **Mi cuenta**
   para crear su contraseña de inmediato. El código permite entrar hasta que se
   cree esa contraseña o se vuelva a rotar. No caduca por tiempo.
3. En el ensayo verificá que las sesiones, el código y la contraseña anteriores
   ya no sirven. Después de activar la nueva contraseña, probá que el código
   recién emitido también dejó de funcionar, que se puede entrar con usuario y
   contraseña tras reiniciar la API y que el otro rol conserva su acceso.
   Compará saldos y movimientos.
4. Hacé una nueva copia coherente de base y configuración. Conservá en privado
   las tarjetas actualizadas para futuras rotaciones.

## Interrupción

PostgreSQL y los archivos no comparten una transacción. Si existe
`~/feria/config/.rotacion.json`, contiene secretos. No lo imprimas, borres ni edites.
No reiniciar ni desplegar. Corregir el problema de espacio, conectividad o permisos
y repetir el comando original con `--reanudar`, por ejemplo
`python3 -B deploy/rotar.py --cuenta p01c --reanudar` para Caja 01.
Si se interrumpió el alta inicial de Seven Cats, usá la misma herramienta de alta.
Si la transacción ya se confirmó se terminan los archivos sin otra rotación.
Si la base no coincide con ninguno de los dos estados o la cuenta está deshabilitada,
detenerse y escalar al operador. No restaurar una base antigua sobre ventas nuevas.
Para invalidar una clave recién entregada, hacer otra rotación completa, no reactivar
una clave potencialmente expuesta. Las versiones previas de operar.sh no conocen el bloqueo.
