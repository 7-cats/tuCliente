import { exigir } from '../server/error-api.mjs';
import { no } from './modelo.mjs';

// Importes en centavos. Los créditos de $5 son una unidad comercial, no se redondea a créditos enteros.
const plan = (name, credits) => ({
  id: name.toLowerCase(),
  name,
  credits,
  cap: credits * 500,
  fee: 450000 + credits * 50,
});
export const planes = [
  plan('Inicial', 1000),
  plan('Feria', 3000),
  plan('Activo', 9000),
  plan('Crecimiento', 18000),
  plan('Pro', 45000),
  plan('Red', 90000),
];
const calendario = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'America/Argentina/Buenos_Aires',
  month: '2-digit',
  year: 'numeric',
});
export function periodo(fecha) {
  const partes = calendario.formatToParts(fecha);
  return partes.find((p) => p.type === 'year').value + '-' + partes.find((p) => p.type === 'month').value;
}

export async function instalarMembresias(tx, fecha, puestos) {
  // Solo una aprobación nueva asigna un mes. Los comprobantes anteriores conservan sus importes.
  await tx.query('ALTER TABLE piloto.feria_turnos ADD COLUMN IF NOT EXISTS periodo text');
  await tx.query(`CREATE INDEX IF NOT EXISTS feria_emision ON piloto.feria_turnos(periodo,local_id)
    WHERE estado='ok' AND periodo IS NOT NULL`);
  await tx.query(`CREATE TABLE IF NOT EXISTS piloto.feria_planes(
    local_id text NOT NULL REFERENCES piloto.locales(id), periodo text NOT NULL,
    plan text NOT NULL, cupo int NOT NULL CHECK(cupo>0), tarifa int NOT NULL CHECK(tarifa>=0),
    PRIMARY KEY(local_id,periodo))`);
  const inicial = planes[0];
  await tx.query(
    `INSERT INTO piloto.feria_planes(local_id,periodo,plan,cupo,tarifa)
    SELECT id,$2,$3,$4,$5 FROM piloto.locales l WHERE id=ANY($1::text[])
    AND NOT EXISTS (SELECT 1 FROM piloto.feria_planes p WHERE p.local_id=l.id)
    ON CONFLICT DO NOTHING`,
    [puestos, periodo(fecha), inicial.id, inicial.cap, inicial.fee],
  );
  await tx.query(`UPDATE piloto.feria_turnos SET estado='cancel',fin=now()
    WHERE estado='approve' AND (detalle->>'comision')::int>0`);
}

// Los cambios rigen desde el mes elegido. Conservar los precios permite reconstruir los cierres.
async function contratos(tx, mes, local) {
  const { rows } = await tx.query(
    `SELECT local_id,periodo,plan AS id,cupo AS cap,tarifa AS fee
    FROM piloto.feria_planes WHERE periodo<=$1 AND ($2::text IS NULL OR local_id=$2)
    ORDER BY periodo DESC`,
    [mes, local],
  );
  return rows;
}
function vigente(lista, id, mes) {
  return lista.find((p) => p.local_id === id && p.periodo <= mes) ?? planes[0];
}

// El mismo bloqueo de feria_config protege la consulta y la mutación. El cupo se reserva
// hasta la confirmación o el vencimiento. Al cruzar de mes cuenta la hora de aprobación.
export async function cupos(tx, fecha, local = null, excluir = null, contratosLeidos) {
  const mes = periodo(fecha);
  const lista = contratosLeidos ?? (await contratos(tx, mes, local));
  const { rows } = await tx.query(
    `SELECT local_id, SUM((detalle->>'credito')::int) AS total
    FROM piloto.feria_turnos WHERE ($1::text IS NULL OR local_id=$1) AND
      ((estado='ok' AND periodo=$2) OR
       (estado='approve' AND vence>$3 AND numero IS DISTINCT FROM $4::int))
    GROUP BY local_id`,
    [local, mes, fecha, excluir],
  );
  const ocupados = new Map(rows.map((r) => [r.local_id, Number(r.total)]));
  return (id) => Math.max(0, vigente(lista, id, mes).cap - (ocupados.get(id) ?? 0));
}
export async function exigirCupo(tx, fecha, id, credito, excluir) {
  if (!credito) return;
  const disponible = await cupos(tx, fecha, id, excluir);
  exigir(
    credito <= disponible(id),
    409,
    'El cupo del mes no alcanza para esta compra. Pedí a la organización que amplíe el plan.',
  );
}

export async function cambiarPlan(tx, fecha, id, accion) {
  const mes = periodo(fecha);
  const nuevo = planes.find((p) => p.id === accion.plan);
  exigir(nuevo, 400, 'Elegí un plan válido.');
  const lista = await contratos(tx, mes, id);
  const actual = vigente(lista, id, mes);
  exigir(
    accion.period === mes && accion.previous === actual.id && actual.id !== nuevo.id,
    409,
    'Cambió el mes o el plan. Revisá los datos actuales.',
  );
  const libre = (await cupos(tx, fecha, id, null, lista))(id);
  exigir(
    nuevo.cap >= actual.cap - libre,
    409,
    'El nuevo cupo no cubre el crédito emitido y las confirmaciones pendientes.',
  );
  await tx.query(
    `INSERT INTO piloto.feria_planes(local_id,periodo,plan,cupo,tarifa)
    VALUES($1,$2,$3,$4,$5) ON CONFLICT(local_id,periodo) DO UPDATE
    SET plan=excluded.plan,cupo=excluded.cupo,tarifa=excluded.tarifa`,
    [id, mes, nuevo.id, nuevo.cap, nuevo.fee],
  );
  return [id, mes, actual.id, nuevo.id].join(' ');
}

export async function mensual(tx, shops, fecha, local = null) {
  const mes = periodo(fecha);
  const lista = await contratos(tx, mes, local);
  // Un visitante cuenta una vez por puesto y mes, aunque vuelva en distintas ediciones.
  const { rows } = await tx.query(
    `SELECT periodo,local_id,COUNT(*) AS customers,
    COUNT(*) FILTER(WHERE visitas>1) AS recurrentes,SUM(visitas) AS visitas,
    SUM(pago) AS pago,SUM(emitido) AS emitido,SUM(canje) AS canje
    FROM (
      SELECT periodo,local_id,cliente_id,COUNT(*) AS visitas,
        SUM((detalle->>'paid')::bigint) AS pago, SUM((detalle->>'credito')::bigint) AS emitido,
        SUM((detalle->>'used')::bigint) AS canje
      FROM piloto.feria_turnos WHERE estado='ok' AND periodo<=$1
        AND ($2::text IS NULL OR local_id=$2) GROUP BY periodo,local_id,cliente_id
    ) por_persona GROUP BY periodo,local_id`,
    [mes, local],
  );
  const resumen = new Map(rows.map((r) => [r.periodo + r.local_id, r]));
  // Todos los puestos tienen abono desde el alta, también en meses sin actividad.
  const inicio = lista.at(-1)?.periodo ?? mes;
  const periodos = [];
  const cursor = new Date(mes + '-01T00:00:00Z');
  while (cursor.toISOString().slice(0, 7) > inicio) {
    cursor.setUTCMonth(cursor.getUTCMonth() - 1);
    periodos.push(cursor.toISOString().slice(0, 7));
  }
  const disponible = await cupos(tx, fecha, local, null, lista);
  const detalle = (period) =>
    shops.flatMap(({ name }, i) => {
      const id = 'p' + no(i);
      if (local && id !== local) return [];
      const { id: plan, cap, fee } = vigente(lista, id, period);
      const r = resumen.get(period + id);
      const issued = Number(r?.emitido ?? 0),
        used = Number(r?.canje ?? 0);
      return [
        {
          i,
          name,
          plan,
          cap,
          fee,
          issued,
          used,
          remaining: cap - issued,
          first: fee + cap,
          due: fee + issued - used,
          ...(period === mes && { quota: disponible(id) }),
          paid: Number(r?.pago ?? 0),
          visits: Number(r?.visitas ?? 0),
          customers: Number(r?.customers ?? 0),
          returning: Number(r?.recurrentes ?? 0),
        },
      ];
    });
  return {
    period: mes,
    plans: planes,
    rows: detalle(mes),
    history: periodos.map((period) => ({ period, rows: detalle(period) })),
  };
}
