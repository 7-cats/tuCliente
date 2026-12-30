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

export function liquidarCanjes(cap, issued, used) {
  const reused = Math.max(0, issued - cap);
  return { reused, discount: Math.max(0, used - reused) };
}

async function limites(tx, local) {
  const { rows } = await tx.query(
    `SELECT local_id,estado,habilitado,suspendido,programado,remanente FROM piloto.feria_contratos
    WHERE ($1::text IS NULL OR local_id=$1) AND estado<>'prueba'`,
    [local],
  );
  return new Map(rows.map((r) => [r.local_id, r]));
}
function libre(contrato, cap, ocupado) {
  return contrato?.suspendido ? 0 : Math.max(0, (contrato?.habilitado ?? cap) - ocupado);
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
      FROM piloto.feria_turnos t WHERE ($1::text IS NULL OR local_id=$1) AND
        t.numero>coalesce((SELECT desde_turno FROM piloto.feria_contratos c WHERE c.local_id=t.local_id),0) AND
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
  const gestion = await limites(tx, local);
  return (id) => libre(gestion.get(id), vigente(lista, id, mes).cap, ocupado(id).total);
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
  exigir(!(await limites(tx, id)).has(id), 409, 'Programá el cambio del próximo mes en Cobros.');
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
  const version = await tx.query(
    `UPDATE piloto.feria_contratos SET version=version+1
    WHERE local_id=$1 AND proxima_revision IS NULL RETURNING version`,
    [id],
  );
  exigir(version.rows.length, 409, 'Cancelá el inicio programado en Cobros antes de cambiar de plan.');
  return [id, mes, actual.id, nuevo.id].join(' ');
}

// La promoción que figuraba en el comprobante puede haber cambiado de nombre
// o estar pausada en el catálogo. Un descuento libre no cuenta como promoción.
async function promocionesUsadas(tx, mes, local) {
  const { rows } = await tx.query(
    `SELECT periodo,local_id,COALESCE(detalle->>'offerId','feria') AS id,detalle->>'promo' AS titulo,
      COUNT(*) AS cantidad,SUM((detalle->>'used')::bigint) AS consumido
    FROM piloto.feria_turnos t WHERE estado='ok' AND periodo<=$1
      AND numero>coalesce((SELECT desde_turno FROM piloto.feria_cuotas c WHERE c.local_id=t.local_id AND c.periodo=t.periodo),0)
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
  const gestion = await limites(tx, local);
  const facturado = (
    await tx.query(
      `SELECT c.local_id,c.periodo,c.inicial,c.tarifa,c.cupo,c.importe,c.abonado,c.desde_turno,
    coalesce(f.saldo_favor,c.saldo_favor) AS saldo_favor
    FROM piloto.feria_cuotas c LEFT JOIN piloto.feria_cierres f ON f.ref=c.ref
    WHERE ($1::text IS NULL OR c.local_id=$1)`,
      [local],
    )
  ).rows;
  const ordenes = new Map(facturado.map((c) => [c.periodo + c.local_id, c]));
  const inicioCobro = new Map();
  for (const c of facturado) {
    if (!inicioCobro.has(c.local_id) || c.periodo < inicioCobro.get(c.local_id))
      inicioCobro.set(c.local_id, c.periodo);
  }
  // Un visitante cuenta una vez por puesto y mes, aunque vuelva en distintas ediciones.
  const { rows } = await tx.query(
    `SELECT periodo,local_id,COUNT(*) AS customers,
    COUNT(*) FILTER(WHERE visitas>1) AS recurrentes,SUM(visitas) AS visitas,
    SUM(pago) AS pago,SUM(emitido) AS emitido,SUM(canje) AS canje
    FROM (
      SELECT periodo,local_id,cliente_id,COUNT(*) AS visitas,
        SUM((detalle->>'paid')::bigint) AS pago, SUM((detalle->>'credito')::bigint) AS emitido,
        SUM((detalle->>'used')::bigint) AS canje
      FROM piloto.feria_turnos t WHERE estado='ok' AND periodo<=$1
        AND numero>coalesce((SELECT desde_turno FROM piloto.feria_cuotas c WHERE c.local_id=t.local_id AND c.periodo=t.periodo),0)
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
      const planVigente = vigente(lista, id, period);
      const r = resumen.get(period + id);
      const contrato = gestion.get(id);
      const orden = ordenes.get(period + id);
      const gestionado = !!contrato && period >= inicioCobro.get(id);
      const { id: plan } = planVigente;
      const cap = gestionado && !orden ? 0 : planVigente.cap;
      const fee = gestionado && !orden ? 0 : planVigente.fee;
      const issued = Number(r?.emitido ?? 0),
        used = Number(r?.canje ?? 0),
        capacity = cap + used,
        remaining = capacity - issued,
        reserved = period === mes ? ocupado(id).reserved : 0,
        promos = promociones.get(period + id) ?? [];
      // La cuota incluye el cupo del mes. Solo al agotarlo se empiezan a reutilizar
      // los canjes. Una reserva sin confirmar no genera consumo ni descuento.
      const { reused, discount } = liquidarCanjes(cap, issued, used);
      const first = fee + cap;
      const proxima = ordenes.get(siguiente + id);
      // Un alta posterior a una baja no fue una renovación. Los meses sin
      // servicio no crean obligaciones. El saldo retenido se imputa al reactivar.
      const renueva =
        period === mes
          ? contrato?.estado === 'activo' &&
            contrato.programado !== 'baja' &&
            orden &&
            Number(orden.abonado) >= Number(orden.importe)
          : proxima && !proxima.inicial;
      const cambio = period === mes ? contrato?.programado : null;
      const renovacion = planes.find((p) => p.id === cambio) ?? vigente(lista, id, siguiente);
      const renewalPrice =
        gestionado && !renueva
          ? 0
          : gestionado && period !== mes
            ? proxima.tarifa + proxima.cupo
            : renovacion.fee + renovacion.cap;
      const carryIn = orden
        ? Number(orden.saldo_favor)
        : gestionado && period === mes
          ? Number(contrato.remanente)
          : (saldos.get(id) ?? 0);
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
          ...(gestionado && { managed: true, sinRenovacion: !renueva, corte: !!orden?.desde_turno }),
          ...(period === mes && { quota: libre(contrato, cap, issued - used + reserved) }),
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
