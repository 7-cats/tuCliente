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

// Una compra mixta puede financiar su propio crédito. El excedente del canje
// solo queda disponible para otros turnos cuando se confirma la operación.
async function ocupacion(tx, fecha, local, excluir = null) {
  const { rows } = await tx.query(
    `SELECT local_id,
      SUM(neto) FILTER (WHERE estado='ok') AS confirmado,
      SUM(GREATEST(neto,0)) FILTER (WHERE estado='approve') AS reservado
    FROM (
      SELECT local_id,estado,(detalle->>'credito')::bigint - (detalle->>'used')::bigint AS neto
      FROM piloto.feria_turnos WHERE ($1::text IS NULL OR local_id=$1) AND
        ((estado='ok' AND periodo=$2) OR
         (estado='approve' AND vence>$3 AND numero IS DISTINCT FROM $4::int))
    ) movimientos
    GROUP BY local_id`,
    [local, periodo(fecha), fecha, excluir],
  );
  const saldos = new Map(
    rows.map((r) => [
      r.local_id,
      {
        reserved: Number(r.reservado),
        total: Number(r.confirmado) + Number(r.reservado),
      },
    ]),
  );
  return (id) => saldos.get(id) ?? { reserved: 0, total: 0 };
}

// El mismo bloqueo de feria_config protege la consulta y la mutación.
export async function cupos(tx, fecha, local = null, excluir = null) {
  const mes = periodo(fecha);
  const lista = await contratos(tx, mes, local);
  const ocupado = await ocupacion(tx, fecha, local, excluir);
  return (id) => Math.max(0, vigente(lista, id, mes).cap - ocupado(id).total);
}
export async function exigirCupo(tx, fecha, id, credito, excluir, used = 0) {
  if (credito <= used) return;
  const disponible = await cupos(tx, fecha, id, excluir);
  exigir(
    credito - used <= disponible(id),
    409,
    'El cupo del mes no alcanza para esta compra. Consultá a Seven Cats para ampliarlo.',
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
  const ocupado = await ocupacion(tx, fecha, id);
  exigir(
    nuevo.cap >= ocupado(id).total,
    409,
    'Aun contando los canjes, el nuevo cupo no cubre el crédito otorgado y las reservas.',
  );
  await tx.query(
    `INSERT INTO piloto.feria_planes(local_id,periodo,plan,cupo,tarifa)
    VALUES($1,$2,$3,$4,$5) ON CONFLICT(local_id,periodo) DO UPDATE
    SET plan=excluded.plan,cupo=excluded.cupo,tarifa=excluded.tarifa`,
    [id, mes, nuevo.id, nuevo.cap, nuevo.fee],
  );
  return [id, mes, actual.id, nuevo.id].join(' ');
}

// La promoción que figuraba en el comprobante puede haber cambiado de nombre
// o estar pausada en el catálogo. Un descuento libre no cuenta como promoción.
async function promocionesUsadas(tx, mes, local) {
  const { rows } = await tx.query(
    `SELECT periodo,local_id,COALESCE(detalle->>'offerId','feria') AS id,detalle->>'promo' AS titulo,
      COUNT(*) AS cantidad,SUM((detalle->>'used')::bigint) AS consumido
    FROM piloto.feria_turnos WHERE estado='ok' AND periodo<=$1
      AND ($2::text IS NULL OR local_id=$2) AND detalle->>'promo'<>''
    GROUP BY periodo,local_id,id,titulo
    ORDER BY cantidad DESC,titulo,id`,
    [mes, local],
  );
  const agrupadas = new Map();
  for (const r of rows) {
    const clave = r.periodo + r.local_id;
    if (!agrupadas.has(clave)) agrupadas.set(clave, []);
    agrupadas.get(clave).push({
      id: r.id,
      title: r.titulo,
      count: Number(r.cantidad),
      used: Number(r.consumido),
    });
  }
  return agrupadas;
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
  const ocupado = await ocupacion(tx, fecha, local);
  const promociones = await promocionesUsadas(tx, mes, local);
  // Reconstruir desde el primer cierre con movimientos confirmados. Consultar el
  // informe varias veces nunca consume el saldo ni modifica el cupo de emisión.
  const saldos = new Map();
  const detalle = (period, siguiente) =>
    shops.flatMap(({ name }, i) => {
      const id = 'p' + no(i);
      if (local && id !== local) return [];
      const { id: plan, cap, fee } = vigente(lista, id, period);
      const r = resumen.get(period + id);
      const issued = Number(r?.emitido ?? 0),
        used = Number(r?.canje ?? 0),
        capacity = cap + used,
        remaining = capacity - issued,
        reserved = period === mes ? ocupado(id).reserved : 0,
        promos = promociones.get(period + id) ?? [];
      // La cuota incluye el cupo del mes. Solo al agotarlo se empiezan a reutilizar
      // los canjes. Una reserva sin confirmar no genera consumo ni descuento.
      const reused = Math.max(0, issued - cap);
      const discount = Math.max(0, used - reused);
      const first = fee + cap;
      const renovacion = vigente(lista, id, siguiente);
      const renewalPrice = renovacion.fee + renovacion.cap;
      const carryIn = saldos.get(id) ?? 0;
      const due = renewalPrice - discount - carryIn;
      const carryOut = Math.max(0, -due);
      saldos.set(id, carryOut);
      return [
        {
          i,
          name,
          plan,
          cap,
          fee,
          issued,
          used,
          capacity,
          remaining,
          reserved,
          promos,
          promoCount: promos.reduce((suma, p) => suma + p.count, 0),
          first,
          reused,
          discount,
          expired: period === mes ? null : Math.max(0, cap - issued),
          renewalPrice,
          carryIn,
          carryOut,
          due,
          ...(period === mes && { quota: Math.max(0, remaining - reserved) }),
          paid: Number(r?.pago ?? 0),
          visits: Number(r?.visitas ?? 0),
          customers: Number(r?.customers ?? 0),
          returning: Number(r?.recurrentes ?? 0),
        },
      ];
    });
  const history = [];
  for (let i = periodos.length - 1; i >= 0; i--) {
    const period = periodos[i];
    history.push({ period, rows: detalle(period, periodos[i - 1] ?? mes) });
  }
  return {
    period: mes,
    plans: planes,
    // Si el próximo mes todavía no empezó, estimar con el plan vigente.
    rows: detalle(mes, mes),
    history: history.reverse(),
  };
}
