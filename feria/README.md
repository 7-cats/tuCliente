# TuCliente · Feria de artesanos

Para probar con **celulares, cuentas por rol y datos persistentes**, seguí la [guía del piloto](PILOTO.md).

## Maqueta con cambio de rol

Prototipo de diseño en el repositorio del piloto. Comparte el cálculo del 5%, el valor de los sellos, el formato de importes y los íconos. La sala tiene datos sintéticos y permite cambiar de rol para ensayar. Nunca llama a la API real, debita dinero ni usa los accesos del piloto. Los nombres, el plano y los productos son ilustrativos.

## Ensayo de cinco minutos

1. En una computadora, abrir Puesto, elegir 01 Tierra Roja y mostrar el QR. En un celular de la misma red, escanear con la cámara del teléfono y elegir Primera visita. Usar un alias ficticio. En una sola pantalla se puede simular el escaneo y cambiar de rol.
2. En caja ingresar 12.000, revisar los $540 y pedir confirmación. Con el aporte de ejemplo del 5% y la comisión del 10% del aporte, la billetera confirma un sello de $500 y $40 de avance.
3. Ir al puesto 08 Café del Río. Desde el celular del visitante elegir un sello y avisar al puesto. En caja comprobar que aparece un descuento de $500 e ingresar $6.000. Probar primero Rechazar. Volver a elegir un sello y aprobar la nueva propuesta. El visitante paga $5.500 y suma automáticamente $247,50 de crédito. Con los $40 anteriores le quedan $287,50. Al comercio le quedan $225 a favor por esta operación tras descontar el aporte de $275 de los $500 del canje. El cobro ocurre por fuera del prototipo.
4. En Organización, revisar las filas de ambos puestos y exportar el CSV. El ensayo inicial ya incluye otras compras. Para arrancar una edición con contadores en cero se puede cerrar la de ejemplo y abrir otra antes del paso 1.
5. Cerrar con la fila de atención vacía y abrir el siguiente fin de semana. El saldo continúa. Al volver a comprar con el mismo alias se refleja la repetición entre ediciones. La cifra de varios puestos cuenta visitantes con movimientos en dos o más puestos distintos de la edición. Ninguna de las dos métricas prueba ventas incrementales.

## Decisiones y límites de esta prueba

- Visitante. Puede navegar el plano por número o buscar por rubro y nombre sin acentos. Un código fijo indica el puesto mientras dura la sala. Al anunciarse elige cuántos sellos usar, incluido cero, y abre un turno de cinco minutos. En esta maqueta, para cambiar la cantidad hay que cancelar el turno y avisar de nuevo. La caja ve la elección y solo ingresa el total antes del descuento. El importe se confirma en la billetera. Si la persona cancela o el turno vence, no hay movimiento. El alias agiliza el ensayo. El DNI y la recuperación segura de una cuenta siguen en el alcance del producto real.
- Puesto. Se atiende desde el celular, se pueden cambiar los precios en sellos y pausar la promoción. El crédito se calcula automáticamente sobre el dinero pagado después de aplicar los sellos. Si el canje cubre el total, no se genera crédito. Un beneficio del catálogo se canjea por su valor en sellos. Un pedido pendiente bloquea cambios a esa promoción.
- Organización. Activa o pausa cada puesto, configura el porcentaje para movimientos nuevos y revisa el cierre simulado por edición. El 5% es solo una hipótesis. Con aporte cero quedan habilitados los canjes de saldo previo. No se modela patrocinio externo. La comisión de prueba permanece en el 10% del aporte. Los cálculos usan centavos.
- La simulación permite ver y alternar todos los roles. No ingresar datos personales. La versión en red conserva el estado en memoria, consulta cambios cada 1,5 segundos y descarta escrituras sobre versiones viejas. Al desconectarse se debe revisar el estado antes de reintentar. Reiniciar el proceso crea otra sala y otros enlaces. No reutilizar estos carteles para el evento.
- Antes de la feria, acordar con organización la ubicación de los 15 puestos, horarios, aporte y quién cubre los canjes. Validar con artesanos el tiempo en caja y si se entiende el monto neto. Probar señal y vuelta tras desconexión con dos teléfonos reales. Integrar con sesiones separadas y persistencia del piloto, revisar acceso y recuperación de la billetera, definir tratamiento de datos, publicar con HTTPS y ensayar un cierre supervisado antes de habilitar valor real.

## Reproducir desde la raíz del repo

Con las dependencias del proyecto instaladas, usar `node feria/armar.mjs ruta-de-salida.html` para un archivo autónomo con almacenamiento del navegador. Usar `node feria/servidor.mjs` para una sala efímera en localhost. Se puede configurar FERIA_HOST con la IP privada del equipo y FERIA_PORT para otra computadora de la misma red de ensayo. Abrir la URL que imprime el proceso. En Organización se imprimen los 15 carteles de esa sala.

Ejecutar `node --test feria/modelo.test.mjs`. Las pruebas de interfaz en Windows usan Python con Playwright y Chrome, y la carpeta outputs de la sesión. Desde feria, `python -X utf8 flujo.py` levanta una sala aislada en el puerto 4187, prueba dos contextos y el HTML autónomo y cierra el servidor de prueba. `python prueba.py` captura cinco anchos. `python carteles.py URL-DE-LA-SALA` decodifica cada QR con jsQR y prepara la impresión.
