# tuCliente · Prueba con celulares

Usá una Wi-Fi de confianza, sin aislamiento entre equipos. La PC que corre el servidor tiene que mantenerse encendida y conectada. Usá datos inventados. La prueba usa HTTP local, las claves funcionan como contraseñas y los importes son ficticios. No se hacen cobros ni transferencias.

## Preparar los teléfonos

Abrí en la PC el archivo privado `.tucliente-piloto/feria/Accesos.html` desde la raíz del repo. Escaneá una tarjeta por teléfono con la cámara. Podés usar distintos perfiles de navegador para separar cuentas. Las pestañas normales de un mismo navegador comparten sesión. Para cambiar de cuenta, tocá Salir y escaneá el nuevo acceso. Las sesiones duran 24 horas. Conservá las claves en privado, incluso después de salir.

| Cuenta | Qué puede hacer |
| --- | --- |
| Visitante | Anunciarse en un puesto, ver su billetera y movimientos, aprobar o rechazar sus operaciones. |
| Caja | Ver solo la fila de su puesto, proponer un importe, aplicar sellos o pedir una promoción, cancelar y consultar resultados recientes. |
| Responsable | Operar su caja, editar su promoción y ver los totales de su puesto para la edición actual. |
| Organización | Ver datos agregados, imprimir los QR públicos, ajustar el aporte, pausar puestos, cerrar y abrir ediciones y descargar el CSV. |

El QR de cada cartel público solo indica el puesto. También se puede elegir desde el plano. Para registrar otra billetera, elegí Primera visita y guardá la clave privada que se muestra una vez. El DNI ficticio identifica la cuenta y por sí solo no habilita el acceso. No hay recuperación automática de claves.

## Recorrido de cinco minutos

1. Abrí Mora en un celular, Caja 01 en otro y Responsable 02 en un tercero. Con dos celulares, cambiá de cuenta en el segundo cuando termine la primera compra. Abrí Organización en la PC haciendo clic en su tarjeta.
2. Desde Mora, tocá Estoy en un puesto y avisá a Tierra Roja. También podés escanear su QR público con el mismo navegador. Cotejá el número de turno. La caja carga $30.000 con acumulación, pide confirmación y Mora confirma. Con el aporte de ensayo del 5% y la comisión del 10% del aporte, quedan dos sellos completos y $350 de avance.
3. En Nudo Sur repetí el aviso. Cargá $1.000, elegí un sello y dejá activada la acumulación. Mora revisa y aprueba. La caja debe ver el turno confirmado por $500. La billetera conserva un sello y $372,50 de avance. El dinero se cobra por fuera de la aplicación.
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
- `python feria/ensayo.py` usa Playwright con Chrome y cuatro contextos independientes en una base efímera.
- `python feria/carteles.py http://192.168.1.21:4186/ --piloto` requiere el servidor en esa dirección. Verifica los 15 QR, produce un PDF en outputs del espacio de trabajo y cierra la sesión de prueba.
