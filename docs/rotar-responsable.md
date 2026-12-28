# Rotar el acceso de Responsable de feria

Solo para un operador autorizado en la cuenta de servicio, sin sudo, sin exponer
un endpoint ni delegar Docker. Requiere Linux, Python 3.10+, el contexto Docker
`rootless` local y la instalación estándar en `~/feria` con `Accesos.html` privado.
No modifica permisos de operadores ni envía credenciales.

Publicar esta herramienta deja los accesos intactos. La rotación requiere que
`feria.env` y el contenedor de la API indiquen `PGDATABASE=tucliente`. Si se
activó una base restaurada, la herramienta se detiene antes de escribir.
Conservar la base activa y consultar al operador responsable de la restauración.

Antes de habilitar: probar en una instalación descartable con PostgreSQL 17 y
configuración propia. Verificar el puesto en el plano. Respaldar juntos base y
configuración en almacenamiento privado. No solapar con copias, restauración,
despliegue o cambios manuales. Reservar una ventana sin operaciones del puesto.

Desde la revisión aprobada, para Tierra Roja (01):

```sh
python3 -B -m unittest discover -s deploy -p test_rotar.py
python3 -B deploy/rotar.py 01
FERIA_ROOT="$HOME/feria" bash deploy/operar.sh comprobar
```

El comando acepta 01 a 15. Actualiza únicamente el hash del responsable habilitado
y elimina sus sesiones en la misma transacción. No cancela solicitudes ya en curso.
Conserva el inodo de `staff_hashes` y reemplaza solo la tarjeta correspondiente en
`config/Accesos.html` por una clave textual sin QR. Abrir en privado: entregar
solo esa clave por el canal verificado, nunca el HTML completo. Descartar el QR
anterior. En ensayo, comprobar que la sesión y clave anteriores ya no sirven,
que la nueva entra como Responsable del puesto correcto, que Caja conserva su
acceso y que tras reiniciar la API sigue disponible. Comparar saldos y movimientos.
Hacer una nueva copia coherente de la base y configuración después de la rotación.

## Interrupción

PostgreSQL y los archivos no comparten una transacción. Si existe
`~/feria/config/.rotacion.json`, contiene secretos: no imprimir, borrar ni editar.
No reiniciar ni desplegar. Corregir el problema de espacio, conectividad o permisos
y ejecutar `python3 -B deploy/rotar.py 01 --reanudar` con el mismo puesto.
Si la transacción ya se confirmó se terminan los archivos sin otra rotación.
Si la base no coincide con ninguno de los dos estados o la cuenta está deshabilitada,
detenerse y escalar al operador. No restaurar una base antigua sobre ventas nuevas.
Para invalidar una clave recién entregada, hacer otra rotación completa, no reactivar
una clave potencialmente expuesta. Las versiones previas de operar.sh no conocen el bloqueo.
