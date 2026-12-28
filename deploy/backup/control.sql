-- Informe de control estable para la copia y la restauración, sin mostrar DNI ni claves.
SELECT 'edicion', ed, rate, closed FROM piloto.feria_config;
SELECT 'puestos', count(*), count(*) FILTER (WHERE activo) FROM piloto.locales;
SELECT 'cuentas', count(*) FROM piloto.cuentas;
SELECT 'invitados', count(*) FROM piloto.feria_invitados;
SELECT 'compras', count(*), sum(pagado), sum(aporte), sum(comision), sum(credito) FROM piloto.compras;
SELECT 'canjes', estado, count(*), sum(importe) FROM piloto.canjes GROUP BY estado ORDER BY estado;
SELECT 'turnos', ed, estado, count(*), max(numero) FROM piloto.feria_turnos GROUP BY ed,estado ORDER BY ed,estado;
SELECT 'saldos', encode(sha256(convert_to(cliente_id,'UTF8')),'hex'), sum(credito)
  FROM piloto.movimientos_billetera GROUP BY cliente_id ORDER BY 2;
