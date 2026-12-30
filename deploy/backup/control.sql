-- Informe de control estable para la copia y la restauración, sin mostrar DNI ni claves.
SELECT 'edicion', ed, rate, closed FROM piloto.feria_config;
SELECT 'puestos', count(*), count(*) FILTER (WHERE activo) FROM piloto.locales;
SELECT 'cuentas', count(*) FROM piloto.cuentas;
SELECT EXISTS (SELECT 1 FROM information_schema.columns
  WHERE table_schema='piloto' AND table_name='feria_cuentas' AND column_name='usuario') AS con_usuarios \gset
\if :con_usuarios
SELECT 'accesos', count(*), count(usuario), count(email), count(password_hash), count(google_sub)
  FROM piloto.feria_cuentas;
\endif
SELECT 'invitados', count(*) FROM piloto.feria_invitados;
SELECT 'compras', count(*), sum(pagado), sum(aporte), sum(comision), sum(credito) FROM piloto.compras;
SELECT 'canjes', estado, count(*), sum(importe) FROM piloto.canjes GROUP BY estado ORDER BY estado;
SELECT 'turnos', ed, estado, count(*), max(numero) FROM piloto.feria_turnos GROUP BY ed,estado ORDER BY ed,estado;
-- Las copias previas a las membresías deben seguir generando el informe original.
SELECT to_regclass('piloto.feria_planes') IS NOT NULL AS con_planes \gset
\if :con_planes
SELECT 'plan', periodo, local_id, plan, cupo, tarifa FROM piloto.feria_planes ORDER BY periodo, local_id;
SELECT 'mes', periodo, local_id, sum((detalle->>'credito')::bigint), sum((detalle->>'used')::bigint)
  FROM piloto.feria_turnos WHERE estado='ok' AND periodo IS NOT NULL
  GROUP BY periodo,local_id ORDER BY periodo,local_id;
\endif
SELECT to_regclass('piloto.feria_cuotas') IS NOT NULL AS con_cobros \gset
\if :con_cobros
SELECT 'contratos',estado,count(*),sum(remanente),sum(version) FROM piloto.feria_contratos GROUP BY estado ORDER BY estado;
SELECT 'cuotas',periodo,count(*),sum(importe),sum(abonado),sum(descuento),sum(saldo_favor)
  FROM piloto.feria_cuotas GROUP BY periodo ORDER BY periodo;
SELECT 'cierres',count(*),sum(descuento),sum(vencido) FROM piloto.feria_cierres;
SELECT 'pagos',state,count(*),sum(amount) FROM piloto.feria_pagos GROUP BY state ORDER BY state;
SELECT 'eventos de pago',count(*) FROM piloto.feria_pagos_eventos;
SELECT 'gestiones de cobro',count(*) FROM piloto.feria_gestiones;
\endif
SELECT 'saldos', encode(sha256(convert_to(cliente_id,'UTF8')),'hex'), sum(credito)
  FROM piloto.movimientos_billetera GROUP BY cliente_id ORDER BY 2;
