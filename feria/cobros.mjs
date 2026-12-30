import { digest } from '../server/accesos.mjs';
import { exigir } from '../server/error-api.mjs';
import { instalarPagos, registrarEvento, actividadPagos, gestionarPago } from './pagos.mjs';
import { planes, periodo, liquidarCanjes } from './membresias.mjs';
import { base, no } from './modelo.mjs';

const ids = base.map((_, i) => 'p' + no(i));
const uno = async (tx, sql, args = []) => (await tx.query(sql, args)).rows[0];
const formato = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'America/Argentina/Buenos_Aires',
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
});
export function diaLocal(fecha) {
  const partes = Object.fromEntries(formato.formatToParts(fecha).map((p) => [p.type, p.value]));
  return partes.year + '-' + partes.month + '-' + partes.day;
}
const siguiente = (mes) => {
  const d = new Date(mes + '-01T00:00:00Z');
  d.setUTCMonth(d.getUTCMonth() + 1);
  return d.toISOString().slice(0, 7);
};
function proximaRevision(c, today, parcial) {
  const nuevoMes = siguiente(c.periodo) + '-01';
  if (c.periodo < today.slice(0, 7)) return null;
  if (!parcial || today > c.vence) return nuevoMes;
  const aviso = c.periodo + '-04';
  if (today < aviso) return aviso;
  const fin = new Date(c.vence + 'T00:00:00Z');
  fin.setUTCDate(fin.getUTCDate() + 1);
  return fin.toISOString().slice(0, 10);
}
const validar = (ok) =>
  exigir(ok, 409, 'La cuenta cambió. Revisá los datos actualizados antes de confirmar.');
const permiso = (ok) => exigir(ok, 403, 'Esta cuenta no tiene acceso a esa gestión de cobro.');

// No se migra actividad de demostración a una deuda. La activación marca el
// primer turno computable y la primera orden. Los precios quedan congelados.
export async function instalarCobros(tx) {
  for (const sql of [
    `CREATE TABLE IF NOT EXISTS piloto.feria_cuotas (
      ref text PRIMARY KEY, local_id text NOT NULL REFERENCES piloto.locales(id),
      periodo text NOT NULL, inicial boolean NOT NULL, emision text NOT NULL, vence text NOT NULL,
      plan text NOT NULL, cupo integer NOT NULL CHECK(cupo>0), tarifa integer NOT NULL CHECK(tarifa>=0),
      desde_turno integer NOT NULL, emitido bigint NOT NULL, canje bigint NOT NULL,
      reutilizado bigint NOT NULL, vencido bigint NOT NULL, descuento bigint NOT NULL,
      saldo_anterior bigint NOT NULL, importe bigint NOT NULL, abonado bigint NOT NULL DEFAULT 0,
      saldo_favor bigint NOT NULL, UNIQUE(local_id,periodo),
      CHECK (descuento>=0 AND saldo_anterior>=0 AND importe>=0 AND abonado>=0 AND saldo_favor>=0),
      CHECK (canje=reutilizado+descuento)
    )`,
    `CREATE TABLE IF NOT EXISTS piloto.feria_contratos (
      local_id text PRIMARY KEY REFERENCES piloto.locales(id),
      estado text NOT NULL DEFAULT 'prueba' CHECK(estado IN ('prueba','activo','mora','baja')),
      referencia text REFERENCES piloto.feria_cuotas(ref), version integer NOT NULL DEFAULT 0,
      desde_turno integer NOT NULL DEFAULT 0, programado text, proxima_revision text,
      suspendido boolean NOT NULL DEFAULT false, habilitado integer CHECK(habilitado>=0),
      remanente bigint NOT NULL DEFAULT 0 CHECK(remanente>=0)
    )`,
    `CREATE TABLE IF NOT EXISTS piloto.feria_cierres (
      ref text PRIMARY KEY REFERENCES piloto.feria_cuotas(ref), fecha timestamptz NOT NULL,
      emitido bigint NOT NULL, canje bigint NOT NULL, reutilizado bigint NOT NULL,
      vencido bigint NOT NULL, descuento bigint NOT NULL, saldo_favor bigint NOT NULL
    )`,
    `CREATE TABLE IF NOT EXISTS piloto.feria_gestiones (
      actor text NOT NULL REFERENCES piloto.cuentas(id), solicitud text NOT NULL, huella text NOT NULL,
      fecha timestamptz NOT NULL, accion text NOT NULL, local_id text NOT NULL REFERENCES piloto.locales(id),
      PRIMARY KEY(actor,solicitud)
    )`,
  ])
    await tx.query(sql);
  await tx.query(
    `INSERT INTO piloto.feria_contratos(local_id)
    SELECT id FROM piloto.locales WHERE id=ANY($1::text[]) ON CONFLICT DO NOTHING`,
    [ids],
  );
  await instalarPagos(tx);
}

async function planActual(tx, id, mes) {
  return uno(
    tx,
    `SELECT plan AS id,cupo AS cap,tarifa AS fee FROM piloto.feria_planes
    WHERE local_id=$1 AND periodo<=$2 ORDER BY periodo DESC LIMIT 1`,
    [id, mes],
  );
}
const monto = (c) => Math.max(0, Number(c.importe) - Number(c.abonado));
const datosOrden = (c, today) => ({
  ref: c.ref,
  period: c.periodo,
  first: c.inicial,
  plan: c.plan,
  fee: c.tarifa,
  cap: c.cupo,
  price: c.tarifa + c.cupo,
  issuedDate: c.emision,
  dueDate: c.vence,
  discount: Number(c.descuento),
  carryIn: Number(c.saldo_anterior),
  issued: Number(c.emitido),
  used: Number(c.canje),
  reused: Number(c.reutilizado),
  expired: Number(c.vencido),
  charge: Number(c.importe),
  paid: Number(c.abonado),
  remaining: monto(c),
  credit: Number(c.saldo_favor),
  overdue: today > c.vence && monto(c) > 0,
});
function estadoOrden(o) {
  if (o.review) return 'En revisión';
  if (!o.remaining) return o.credit ? 'A favor' : 'Al día';
  if (o.overdue) return 'Vencida';
  return o.paid ? 'Pago parcial' : 'Pendiente';
}

async function actividad(tx, c) {
  const r = await uno(
    tx,
    `SELECT coalesce(sum((detalle->>'credito')::bigint),0) AS emitido,
    coalesce(sum((detalle->>'used')::bigint),0) AS canje FROM piloto.feria_turnos
    WHERE local_id=$1 AND periodo=$2 AND estado='ok' AND numero>$3`,
    [c.local_id, c.periodo, c.desde_turno],
  );
  const issued = Number(r.emitido),
    used = Number(r.canje);
  const { reused, discount } = liquidarCanjes(c.cupo, issued, used);
  return { issued, used, reused, discount, expired: Math.max(0, c.cupo - issued) };
}
async function cancelar(tx, id, fecha) {
  await tx.query(
    `UPDATE piloto.feria_turnos SET estado='cancel',fin=$2
    WHERE local_id=$1 AND estado IN ('wait','approve')`,
    [id, fecha],
  );
}
const cuenta = (tx, id) => uno(tx, 'SELECT * FROM piloto.feria_contratos WHERE local_id=$1', [id]);
const cuota = (tx, ref) => uno(tx, 'SELECT * FROM piloto.feria_cuotas WHERE ref=$1', [ref]);

// Cada evento financiero se confirma dentro del mismo bloqueo que las ventas.
// Se limita la emisión sin tocar locales.activo ni el acceso del responsable.
async function actualizar(tx, ref, fecha, today) {
  const c = await cuota(tx, ref);
  const { total } = await uno(
    tx,
    `SELECT coalesce(sum(amount),0) AS total FROM piloto.feria_pagos
    WHERE ref=$1 AND state='applied'`,
    [ref],
  );
  const paid = Number(total);
  exigir(Number.isSafeInteger(paid), 409, 'Revisá el importe acumulado.');
  const neto = c.tarifa + c.cupo - Number(c.descuento) - Number(c.saldo_anterior) - paid;
  const credit = Math.max(0, -neto);
  const parcial = neto > 0;
  const { issued, used } = await actividad(tx, c);
  const habilitado = Math.min(c.cupo, Math.max(0, c.cupo - neto));
  const suspendido = parcial && (c.inicial || today > c.vence || issued > habilitado + used);
  const vencida = c.periodo < today.slice(0, 7);
  const cancelada = vencida && !parcial;
  const estado = vencida ? (cancelada ? 'baja' : 'mora') : 'activo';
  const revision = proximaRevision(c, today, parcial);
  await tx.query('UPDATE piloto.feria_cuotas SET abonado=$2,saldo_favor=$3 WHERE ref=$1', [
    ref,
    paid,
    credit,
  ]);
  await tx.query(
    `UPDATE piloto.feria_contratos SET estado=$2,suspendido=$3,habilitado=$4,
    proxima_revision=$5, remanente=CASE WHEN $6 THEN remanente + $7 ELSE remanente END
    WHERE local_id=$1`,
    [
      c.local_id,
      estado,
      suspendido || vencida,
      suspendido || vencida ? 0 : habilitado,
      revision,
      cancelada,
      credit,
    ],
  );
  if (suspendido || vencida || paid < Number(c.abonado)) await cancelar(tx, c.local_id, fecha);
  return { suspendido, credit };
}
async function emitir(
  tx,
  { id, fecha, day, actorId = null, inicial = false, anterior = {}, saldo = 0, desde = 0 },
) {
  const mes = day.slice(0, 7);
  const plan = await planActual(tx, id, mes);
  exigir(plan, 409, 'El puesto necesita un plan para el período.');
  const { issued = 0, used = 0, reused = 0, expired = 0, discount = 0 } = anterior;
  const ref = 'TC-' + mes.replace('-', '') + '-' + id.slice(1);
  const vence = inicial && day > mes + '-05' ? day : mes + '-05';
  const neto = plan.fee + plan.cap - discount - saldo;
  await tx.query(
    `INSERT INTO piloto.feria_cuotas
    (ref,local_id,periodo,inicial,emision,vence,plan,cupo,tarifa,desde_turno,
      emitido,canje,reutilizado,vencido,descuento,saldo_anterior,importe,saldo_favor)
    VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18)`,
    [
      ref,
      id,
      mes,
      inicial,
      day,
      vence,
      plan.id,
      plan.cap,
      plan.fee,
      desde,
      issued,
      used,
      reused,
      expired,
      discount,
      saldo,
      Math.max(0, neto),
      Math.max(0, -neto),
    ],
  );
  await tx.query(
    `UPDATE piloto.feria_contratos SET referencia=$2,desde_turno=$3,programado=NULL,
    version=version+1,remanente=0 WHERE local_id=$1`,
    [id, ref, desde],
  );
  await registrarEvento(tx, ref, actorId, fecha, {
    kind: 'issued',
    text: inicial ? 'Alta de membresía' : 'Renovación mensual',
    detail: ref,
    amount: Math.max(0, neto),
  });
  if (neto <= 0)
    await registrarEvento(tx, ref, null, fecha, {
      kind: 'covered',
      text: 'Cuota cubierta',
      detail: 'Canjes y saldo aplicados',
      amount: 0,
    });
  await actualizar(tx, ref, fecha, day);
}

async function cerrar(tx, contrato, c, fecha) {
  const id = c.local_id;
  const cierre = await actividad(tx, c);
  const { issued, used, reused, expired, discount } = cierre;
  const saldo = Number(c.saldo_favor);
  await cancelar(tx, id, fecha);
  await tx.query(
    `INSERT INTO piloto.feria_cierres(ref,fecha,emitido,canje,reutilizado,vencido,descuento,saldo_favor)
    VALUES($1,$2,$3,$4,$5,$6,$7,$8)`,
    [c.ref, fecha, issued, used, reused, expired, discount, saldo],
  );
  const otro = contrato.programado;
  if (monto(c) > 0 || otro === 'baja') {
    const mora = monto(c) > 0;
    await tx.query(
      `UPDATE piloto.feria_contratos SET estado=$2,suspendido=true,habilitado=0,
      proxima_revision=NULL,programado=NULL,version=version+1,remanente=$3 WHERE local_id=$1`,
      [id, mora ? 'mora' : 'baja', saldo + discount],
    );
    await registrarEvento(tx, c.ref, null, fecha, {
      kind: 'stop',
      text: mora ? 'Renovación suspendida' : 'Baja de membresía',
      detail: mora ? 'Regularizá el período pendiente para poder reactivar.' : 'Se conserva el historial.',
    });
    return;
  }
  const mes = siguiente(c.periodo);
  if (otro) {
    const nuevo = planes.find((p) => p.id === otro);
    await tx.query(
      `INSERT INTO piloto.feria_planes(local_id,periodo,plan,cupo,tarifa)
      VALUES($1,$2,$3,$4,$5)`,
      [id, mes, nuevo.id, nuevo.cap, nuevo.fee],
    );
  }
  const day = mes + '-01';
  await emitir(tx, { id, fecha: new Date(day + 'T03:00:00Z'), day, anterior: cierre, saldo });
}

async function alta(tx, contrato, fecha, day, actorId = null) {
  const id = contrato.local_id;
  const { ultimo } = await uno(
    tx,
    'SELECT coalesce(max(numero),0) AS ultimo FROM piloto.feria_turnos WHERE local_id=$1',
    [id],
  );
  await cancelar(tx, id, fecha);
  await emitir(tx, {
    id,
    fecha,
    day,
    actorId,
    inicial: true,
    desde: ultimo,
    saldo: Number(contrato.remanente),
  });
}

// El temporizador y el primer acceso tras un reinicio usan la misma transición.
// Pasar por cada límite evita cobrar meses de suspensión después de una caída.
export async function avanzarCobros(tx, fecha) {
  const today = diaLocal(fecha);
  const vencimientos = (
    await tx.query(
      `SELECT local_id FROM piloto.feria_contratos
    WHERE proxima_revision<=$1 ORDER BY local_id`,
      [today],
    )
  ).rows;
  for (const { local_id: id } of vencimientos) {
    let contrato = await cuenta(tx, id);
    while (contrato.proxima_revision && contrato.proxima_revision <= today) {
      const corte = contrato.proxima_revision;
      const cuando = new Date(corte + 'T03:00:00Z');
      if (['prueba', 'baja'].includes(contrato.estado)) {
        await alta(tx, contrato, cuando, corte);
        contrato = await cuenta(tx, id);
        continue;
      }
      const c = await cuota(tx, contrato.referencia);
      if (c.periodo < corte.slice(0, 7)) await cerrar(tx, contrato, c, cuando);
      else {
        await actualizar(tx, c.ref, cuando, corte);
        await tx.query('UPDATE piloto.feria_contratos SET version=version+1 WHERE local_id=$1', [id]);
        if (corte > c.vence) {
          await registrarEvento(tx, c.ref, null, cuando, {
            kind: 'overdue',
            text: 'Cuota vencida',
            detail: 'Participación pausada hasta regularizar.',
          });
        } else {
          const info = (await actividadPagos(tx, [c.ref], true)).get(c.ref);
          if (!info.review && !info.follow)
            await registrarEvento(tx, c.ref, null, cuando, {
              kind: 'upcoming',
              text: 'La cuota vence mañana',
              detail: 'Podés informar una transferencia desde Mi membresía.',
            });
        }
      }
      contrato = await cuenta(tx, id);
    }
  }
}
export async function revisarCobros(db, fecha = new Date()) {
  await db.transaction(async (tx) => {
    await tx.query('SELECT unica FROM piloto.feria_config FOR UPDATE');
    await avanzarCobros(tx, fecha);
  });
}

function estimacion(c, actual, mes) {
  if (c.estado !== 'activo' || actual?.period !== mes || actual.remaining || c.programado === 'baja')
    return null;
  const plan = planes.find((p) => p.id === c.programado);
  const price = plan ? plan.cap + plan.fee : c.cupo + c.tarifa;
  const { discount } = liquidarCanjes(c.cupo, Number(c.emitido), Number(c.canje));
  const credit = actual.credit;
  const neto = price - discount - credit;
  return {
    period: siguiente(mes),
    price,
    discount,
    credit,
    due: Math.max(0, neto),
    carryOut: Math.max(0, -neto),
  };
}
async function panel(tx, local, admin, today) {
  const mes = today.slice(0, 7);
  const { rows: cuentas } = await tx.query(
    `SELECT c.*,l.punto,l.nombre,p.plan,p.cupo,p.tarifa,m.emitido,m.canje
    FROM piloto.feria_contratos c JOIN piloto.locales l ON l.id=c.local_id
    JOIN LATERAL (SELECT plan,cupo,tarifa FROM piloto.feria_planes
      WHERE local_id=l.id AND periodo<=$2 ORDER BY periodo DESC LIMIT 1) p ON true
    LEFT JOIN LATERAL (SELECT SUM((detalle->>'credito')::bigint) AS emitido,
      SUM((detalle->>'used')::bigint) AS canje FROM piloto.feria_turnos t
      WHERE c.estado='activo' AND t.local_id=c.local_id AND periodo=$2 AND t.estado='ok'
        AND t.numero>c.desde_turno) m ON true
    WHERE ($1::text IS NULL OR c.local_id=$1) ORDER BY l.punto`,
    [local, mes],
  );
  const { rows: ordenes } = await tx.query(
    `SELECT * FROM piloto.feria_cuotas
    WHERE ($1::text IS NULL OR local_id=$1) ORDER BY periodo DESC`,
    [local],
  );
  const info = await actividadPagos(
    tx,
    ordenes.map((c) => c.ref),
    admin,
  );
  const porLocal = new Map();
  for (const c of ordenes) {
    const o = { ...datosOrden(c, today), ...info.get(c.ref) };
    o.status = estadoOrden(o);
    if (!porLocal.has(c.local_id)) porLocal.set(c.local_id, []);
    porLocal.get(c.local_id).push(o);
  }
  const rows = cuentas.map((c) => {
    const orders = porLocal.get(c.local_id) ?? [];
    for (const o of orders) o.available = o.period === mes ? c.habilitado : 0;
    return {
      i: c.punto - 1,
      name: c.nombre,
      plan: c.plan,
      fee: c.tarifa,
      cap: c.cupo,
      enabled: ['activo', 'mora'].includes(c.estado),
      start: ['prueba', 'baja'].includes(c.estado) ? c.proxima_revision : null,
      suspended: c.suspendido,
      version: c.version,
      orders,
      scheduled: c.programado ? { plan: c.programado, period: siguiente(mes) } : null,
      retained: Number(c.remanente),
      forecast: estimacion(c, orders[0], mes),
    };
  });
  return { today, period: mes, plans: planes, rows };
}

async function operar(tx, actor, admin, datos, fecha) {
  const { i, version, ref, kind, requestId } = datos;
  const today = diaLocal(fecha);
  const mes = periodo(fecha);
  exigir(Number.isInteger(i) && ids[i], 400, 'Elegí un puesto válido.');
  const id = ids[i];
  const delResponsable = ['report', 'claim'].includes(kind);
  permiso(admin ? !delResponsable : actor.local_id === id && delResponsable);
  exigir(
    typeof requestId === 'string' && /^[a-zA-Z0-9_-]{12,100}$/.test(requestId),
    400,
    'Falta identificar la operación.',
  );
  const huella = digest(JSON.stringify(datos, Object.keys(datos).sort()));
  const repetida = await uno(
    tx,
    'SELECT huella FROM piloto.feria_gestiones WHERE actor=$1 AND solicitud=$2',
    [actor.id, requestId],
  );
  if (repetida) {
    exigir(huella === repetida.huella, 409, 'Ese identificador ya corresponde a otra gestión.');
    return;
  }
  const contrato = await cuenta(tx, id);
  validar(contrato && contrato.version === version && (contrato.referencia ?? '') === ref);
  if (['activate', 'planStart', 'cancelStart'].includes(kind)) {
    validar(['prueba', 'baja'].includes(contrato.estado));
    validar(datos.period === undefined || datos.period === mes);
    validar((kind === 'cancelStart') === !!contrato.proxima_revision);
    const anterior = ref && (await cuota(tx, ref));
    validar(!anterior || anterior.periodo < mes);
    if (kind !== 'activate') {
      const inicio = kind === 'planStart' ? siguiente(mes) + '-01' : null;
      await tx.query(
        'UPDATE piloto.feria_contratos SET proxima_revision=$2,version=version+1 WHERE local_id=$1',
        [id, inicio],
      );
    } else {
      exigir(
        !(await uno(
          tx,
          `SELECT 1 FROM piloto.feria_turnos WHERE local_id=$1 AND estado IN ('wait','approve') AND vence>$2`,
          [id, fecha],
        )),
        409,
        'Terminá los turnos pendientes antes de activar la cobranza.',
      );
      await alta(tx, contrato, fecha, today, actor.id);
    }
  } else {
    validar(ref && ['activo', 'mora'].includes(contrato.estado));
    const c = await cuota(tx, ref);
    if (kind === 'schedule') {
      const p = planes.find((p) => p.id === datos.plan);
      exigir(p || datos.plan === 'baja' || datos.plan === '', 400, 'Elegí un plan o una baja.');
      validar(c.periodo === mes && datos.plan !== c.plan && (contrato.programado ?? '') !== datos.plan);
      await tx.query('UPDATE piloto.feria_contratos SET programado=$2 WHERE local_id=$1', [
        id,
        datos.plan || null,
      ]);
      await registrarEvento(tx, ref, actor.id, fecha, {
        kind,
        text: p ? 'Cambio de plan programado' : datos.plan ? 'Baja programada' : 'Programación cancelada',
        detail: p ? p.name + ' · ' + siguiente(mes) : datos.plan ? 'Fin de ' + mes : 'Se mantiene el plan.',
      });
    } else {
      const actividad = (await actividadPagos(tx, [ref], admin)).get(ref);
      const order = { ...datosOrden(c, today), ...actividad };
      await gestionarPago(tx, { actor, admin, order, datos, fecha, today });
      if (['payment', 'verify', 'reverse'].includes(kind)) await actualizar(tx, ref, fecha, today);
    }
    await tx.query('UPDATE piloto.feria_contratos SET version=version+1 WHERE local_id=$1', [id]);
  }
  await tx.query(
    `INSERT INTO piloto.feria_gestiones(actor,solicitud,huella,fecha,accion,local_id)
    VALUES($1,$2,$3,$4,$5,$6)`,
    [actor.id, requestId, huella, fecha, kind, id],
  );
}
export async function cobros({ db, actor, datos, reloj }) {
  const admin = actor.admin && actor.id === 'superadmin';
  permiso(admin || (actor.local_id && actor.gestiona_promociones));
  return db.transaction(async (tx) => {
    await tx.query('SELECT unica FROM piloto.feria_config FOR UPDATE');
    const fecha = reloj();
    await avanzarCobros(tx, fecha);
    if (datos) await operar(tx, actor, admin, datos, fecha);
    return panel(tx, admin ? null : actor.local_id, admin, diaLocal(fecha));
  });
}
