import { randomUUID } from 'node:crypto';
import { digest, nuevaClave } from '../server/accesos.mjs';
import {
  esquemaInvitados,
  datosVisitante,
  iniciar,
  identificar,
  duracion,
  comprobarInvitado,
} from './invitados.mjs';
import { exigir } from '../server/error-api.mjs';
import { confirmarCanjeQr } from '../server/canjes.mjs';
import { base, no, S, monto, stats, maxBeneficios } from './modelo.mjs';
import { instalarFotos, guardarFoto, urlFoto, leerFoto } from './fotos.mjs';
import { instalarCuentas, perfil } from './cuentas.mjs';
import { acceso, referencia, rutasAcceso } from './acceso.mjs';
import { instalarMembresias, cupos, cambiarPlan, exigirCupo, mensual, periodo } from './membresias.mjs';
import { instalarCobros, cobros, avanzarCobros, diaLocal } from './cobros.mjs';

const puesto = (i) => 'p' + no(i);
const promoId = 'feria';
const esBeneficio = (id) =>
  id === promoId || (typeof id === 'string' && /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(id));
const maxTicket = 999999999;
const maxSellos = Math.floor(maxTicket / S);
const esSuperadmin = (a) => a.admin && a.id === 'superadmin';
function rol(a) {
  if (a.admin) return esSuperadmin(a) ? 'Superadmin' : 'Organización';
  if (a.local_id) return a.gestiona_promociones ? 'Responsable' : 'Caja';
  return 'Visitante';
}
export function accesos() {
  const cuentas = [
    { id: 'organizacion', nombre: 'Organización', admin: true },
    { id: 'v1', nombre: 'Mora', dni: '11111111' },
    { id: 'v2', nombre: 'Bruno', dni: '22222222' },
  ];
  base.forEach(([name], i) => {
    for (const gestiona_promociones of [true, false]) {
      const local_id = puesto(i);
      cuentas.push({
        id: local_id + (gestiona_promociones ? 'r' : 'c'),
        nombre: no(i) + ' · ' + name,
        local_id,
        gestiona_promociones,
      });
    }
  });
  cuentas.push({ id: 'superadmin', nombre: 'Seven Cats', admin: true });
  return cuentas.map((a) => ({ ...a, rol: rol(a), clave: nuevaClave() }));
}
export async function instalar(db, usuarios, fecha = new Date()) {
  await db.transaction(async (tx) => {
    for (const sql of [
      esquemaInvitados,
      'CREATE TABLE IF NOT EXISTS piloto.feria_config(unica boolean PRIMARY KEY DEFAULT true CHECK(unica),ed int NOT NULL DEFAULT 1,rate int NOT NULL DEFAULT 5 CHECK(rate BETWEEN 0 AND 10), closed boolean NOT NULL DEFAULT false)',
      'INSERT INTO piloto.feria_config DEFAULT VALUES ON CONFLICT DO NOTHING',
      "CREATE TABLE IF NOT EXISTS piloto.feria_turnos(numero int GENERATED ALWAYS AS IDENTITY PRIMARY KEY, ed int NOT NULL,cliente_id text NOT NULL REFERENCES piloto.cuentas(id),local_id text NOT NULL REFERENCES piloto.locales(id),caja_id text REFERENCES piloto.cuentas(id),estado text NOT NULL CHECK(estado IN ('wait','approve','cancel','ok')),want boolean NOT NULL,creado timestamptz NOT NULL, vence timestamptz NOT NULL, fin timestamptz, detalle jsonb)",
      "ALTER TABLE piloto.feria_turnos ADD COLUMN IF NOT EXISTS intent text CHECK (intent IN ('earn','redeem','promo'))",
      `ALTER TABLE piloto.feria_turnos ADD COLUMN IF NOT EXISTS sellos_elegidos int CHECK (sellos_elegidos BETWEEN 0 AND ${maxSellos})`,
      // Antes se podía pedir un canje sin elegir cantidad. Esos turnos se vuelven a pedir desde el celular.
      `UPDATE piloto.feria_turnos SET estado='cancel', fin=now()
        WHERE estado='wait' AND sellos_elegidos IS NULL AND intent='redeem'`,
      `UPDATE piloto.feria_turnos SET sellos_elegidos=0, intent='earn'
        WHERE estado='wait' AND sellos_elegidos IS NULL AND NOT want`,
      `UPDATE piloto.feria_turnos t SET sellos_elegidos=p.sellos, intent='promo',
        detalle=jsonb_build_object('revision',p.revision)
        FROM piloto.promociones p WHERE t.estado='wait' AND t.sellos_elegidos IS NULL AND t.want
        AND t.local_id=p.local_id AND p.id='feria'`,
      // La propuesta ya enviada sigue necesitando la aprobación de la misma persona.
      `UPDATE piloto.feria_turnos SET sellos_elegidos=(detalle->>'n')::int,
        want=(detalle->>'promo')<>'',
        intent=CASE WHEN (detalle->>'promo')<>'' THEN 'promo'
          WHEN (detalle->>'n')::int>0 THEN 'redeem' ELSE 'earn' END
        WHERE estado='approve' AND sellos_elegidos IS NULL`,
      // Los turnos ya abiertos antes del catálogo solo podían referirse a la promoción original.
      `UPDATE piloto.feria_turnos t SET detalle=t.detalle ||
         jsonb_build_object('offerId',p.id,'promo',coalesce(t.detalle->>'promo',p.titulo))
       FROM piloto.promociones p WHERE t.estado IN ('wait','approve') AND t.want
         AND NOT (t.detalle ? 'offerId') AND p.local_id=t.local_id AND p.id='feria'
         AND t.detalle->>'revision'=p.revision::text`,
      "CREATE UNIQUE INDEX IF NOT EXISTS feria_activo ON piloto.feria_turnos(cliente_id) WHERE estado IN ('wait','approve')",
      'CREATE INDEX IF NOT EXISTS feria_puesto ON piloto.feria_turnos(local_id,ed,numero)',
      'CREATE INDEX IF NOT EXISTS feria_persona ON piloto.feria_turnos(cliente_id,numero)',
      'CREATE TABLE IF NOT EXISTS piloto.feria_eventos(actor text REFERENCES piloto.cuentas(id), ed int NOT NULL, fecha timestamptz NOT NULL, accion text NOT NULL, valor text)',
    ])
      await tx.query(sql);
    await instalarFotos(tx);
    await instalarCuentas(tx);
    for (const [i, [nombre, rubro, titulo, sellos]] of base.entries()) {
      const id = puesto(i);
      await tx.query(
        'INSERT INTO piloto.locales(id,nombre,rubro,punto) VALUES($1,$2,$3,$4) ON CONFLICT DO NOTHING',
        [id, nombre, rubro, i + 1],
      );
      await tx.query(
        "INSERT INTO piloto.promociones(local_id,id,titulo,detalle,sellos,activa) VALUES($1,$2,$3,'',$4,true) ON CONFLICT DO NOTHING",
        [id, promoId, titulo, sellos],
      );
    }
    await instalarMembresias(
      tx,
      fecha,
      base.map((_, i) => puesto(i)),
    );
    await instalarCobros(tx);
    for (const a of usuarios) {
      await tx.query(
        'INSERT INTO piloto.cuentas(id,nombre,clave_hash,dni,local_id,gestiona_promociones,admin) VALUES($1,$2,$3,$4,$5,$6,$7) ON CONFLICT DO NOTHING',
        [
          a.id,
          a.nombre,
          a.clave_hash ?? digest(a.clave),
          a.dni ?? null,
          a.local_id ?? null,
          !!a.gestiona_promociones,
          !!a.admin,
        ],
      );
    }
  });
}
async function alta(db, a) {
  const { dni, nombre } = datosVisitante(a);
  const clave = nuevaClave();
  const r = await db.query(
    'INSERT INTO piloto.cuentas(id,nombre,dni,clave_hash) VALUES($1,$2,$3,$4) ON CONFLICT DO NOTHING RETURNING id',
    [randomUUID(), nombre, dni, digest(clave)],
  );
  exigir(r.rows.length, 409, 'Ese DNI ya está registrado. Ingresá con tu clave.');
  return { clave };
}
const saldoSQL =
  '(SELECT coalesce(sum(credito),0) FROM piloto.movimientos_billetera WHERE cliente_id=t.cliente_id)';
const activos = "estado IN ('wait','approve')";
const uno = async (tx, sql, args = []) => (await tx.query(sql, args)).rows[0];
async function saldoCliente(tx, id) {
  const { saldo } = await uno(
    tx,
    'SELECT coalesce(sum(credito),0) AS saldo FROM piloto.movimientos_billetera WHERE cliente_id=$1',
    [id],
  );
  return Number(saldo);
}
const permiso = (ok) => exigir(ok, 403, 'Tu cuenta no tiene permiso para esta operación.');
const vigente = (ok) => exigir(ok, 409, 'La operación cambió o venció. Revisá los datos actuales.');
const indice = (local) => Number(local.slice(1)) - 1;
const intencion = (n, promo) => (promo ? 'promo' : n ? 'redeem' : 'earn');
function validarCantidad(n) {
  exigir(Number.isInteger(n) && n >= 0 && n <= maxSellos, 400, 'Revisá la cantidad de sellos.');
}
function validarSeleccion(n, saldo, rate) {
  validarCantidad(n);
  exigir(n || rate > 0, 409, 'En este momento solo podés usar sellos.');
  exigir(n * S <= saldo, 409, 'Los sellos disponibles no alcanzan para este canje.');
}
function validarImporte(price, n) {
  exigir(Number.isInteger(price) && price > 0 && price <= maxTicket, 400, 'Revisá el importe de la compra.');
  exigir(n * S <= price, 400, 'El descuento supera la compra. Pedile al cliente que elija menos sellos.');
}
async function catalogo(tx, actor) {
  // El estado se consulta con frecuencia. Solo viaja la URL de cada foto.
  const { rows } = await tx.query(
    `SELECT l.id AS local,l.nombre AS name,l.rubro AS type,
            (l.activo AND NOT coalesce(c.suspendido,false)) AS active, c.suspendido,
            p.id,p.titulo AS title,p.activa AS offer,p.sellos AS cost,p.revision,p.foto_id
     FROM piloto.locales l JOIN piloto.promociones p ON p.local_id=l.id
     LEFT JOIN piloto.feria_contratos c ON c.local_id=l.id
     WHERE l.id=ANY($1::text[]) ORDER BY l.punto,(p.id=$2) DESC,p.titulo,p.id`,
    [base.map((_, i) => puesto(i)), promoId],
  );
  const shops = [];
  for (const { local, name, type, active, suspendido, id, title, offer, cost, revision, foto_id } of rows) {
    if (!esBeneficio(id)) continue;
    const i = indice(local);
    const visible = (active && offer) || (actor.local_id === local && actor.gestiona_promociones);
    if (id === promoId) {
      // Mantener la forma que entienden los celulares con la versión anterior abierta.
      shops[i] = { name, type, active, offer: false, offers: [] };
      if (actor.admin && suspendido) shops[i].unavailable = true;
      if (visible) Object.assign(shops[i], { title, offer, cost, revision });
    }
    if (visible)
      shops[i].offers.push({ id, title, cost, offer, revision, photo: urlFoto(local, id, foto_id) });
  }
  return shops;
}
// La caja y el organizador de la feria nunca reciben el desglose financiero de Seven Cats.
// Las consultas del responsable ya se limitan a su puesto en SQL.
function reporteLocal({ period, plans, rows, history }) {
  const propios = new Set();
  function actividad(r) {
    propios.add(r.plan);
    const {
      i,
      name,
      plan,
      cap,
      capacity,
      issued,
      used,
      remaining,
      quota,
      reserved,
      paid,
      visits,
      customers,
      returning,
      promos,
      promoCount,
      corte,
    } = r;
    return {
      i,
      name,
      plan,
      cap,
      capacity,
      issued,
      used,
      remaining,
      quota,
      reserved,
      paid,
      visits,
      customers,
      returning,
      promos,
      promoCount,
      corte,
    };
  }
  const actual = rows.map(actividad);
  const anteriores = history.map((m) => ({ period: m.period, rows: m.rows.map(actividad) }));
  return {
    period,
    rows: actual,
    history: anteriores,
    plans: plans
      .filter((p) => propios.has(p.id))
      .map(({ id, name, credits, cap }) => ({ id, name, credits, cap })),
  };
}
async function estado(tx, actor, c, fecha, ed) {
  const shops = await catalogo(tx, actor);
  const s = {
    ...c,
    shops,
    live: true,
    guest: !!actor.guest,
    role: rol(actor),
    name: actor.nombre,
    now: +fecha,
    queue: [],
  };
  if (actor.admin) {
    if (esSuperadmin(actor)) s.monthly = await mensual(tx, shops, fecha);
    const n = ed ? Number(ed) : c.ed;
    exigir(Number.isInteger(n) && n >= 1 && n <= c.ed, 400, 'Edición inválida.');
    const registros = (
      await tx.query(
        "SELECT cliente_id,ed,local_id,detalle FROM piloto.feria_turnos WHERE estado='ok' AND ed<=$1",
        [n],
      )
    ).rows;
    const {
      tx: list,
      rows,
      ...rest
    } = stats(
      {
        shops,
        tx: registros.map((t) => ({ ...t.detalle, ed: t.ed, i: indice(t.local_id), id: t.cliente_id })),
      },
      n,
    );
    s.summary = {
      ...(esSuperadmin(actor) ? rest : { people: rest.people, cross: rest.cross, repeat: rest.repeat }),
      rows: rows.map(({ i, name, active, visits, paid, aporte, used, neto }) => ({
        i,
        name,
        active,
        visits,
        ...(esSuperadmin(actor) && { paid, aporte, used, neto }),
      })),
      count: list.length,
      ed: n,
    };
    s.pending = Number(
      (
        await uno(tx, 'SELECT count(*) AS n FROM piloto.feria_turnos WHERE ' + activos + ' AND vence>$1', [
          fecha,
        ])
      ).n,
    );
    return s;
  }
  const local = actor.local_id,
    scope = local ? 't.local_id=$1' : 't.cliente_id=$1',
    key = local || actor.id;
  if (local) {
    s.i = actor.punto - 1;
    if (actor.gestiona_promociones) {
      s.monthly = reporteLocal(await mensual(tx, shops, fecha, local));
      s.quota = s.monthly.rows[0].quota;
    } else s.quota = (await cupos(tx, fecha, local))(local);
  } else {
    const disponible = await cupos(tx, fecha);
    shops.forEach((p, i) => {
      if (!disponible(puesto(i))) p.canEarn = false;
    });
    s.credit = await saldoCliente(tx, key);
    s.billetera = referencia(actor);
    if (!actor.guest) s.acceso = actor.acceso || 'anterior';
  }
  const turns = await tx.query(
    'SELECT t.*,a.nombre,' +
      saldoSQL +
      ' AS saldo FROM piloto.feria_turnos t JOIN piloto.cuentas a ON a.id=t.cliente_id WHERE ' +
      scope +
      ' AND ' +
      activos +
      ' AND vence>$2 ORDER BY numero',
    [key, fecha],
  );
  s.queue = turns.rows.map((t) => ({
    id: t.numero,
    i: indice(t.local_id),
    name: t.nombre,
    stage: t.estado,
    intent: intencion(t.sellos_elegidos, t.want),
    want: t.want,
    end: +new Date(t.vence),
    available: Math.floor(Number(t.saldo) / S),
    ...t.detalle,
    n: t.sellos_elegidos,
  }));
  const receipts = await tx.query(
    'SELECT t.numero,t.estado,t.vence,t.detalle,t.local_id FROM piloto.feria_turnos t WHERE ' +
      scope +
      ' AND ed=$2 AND (fin IS NOT NULL OR vence<=$3) ORDER BY coalesce(fin,vence) DESC,numero DESC LIMIT $4',
    [key, c.ed, fecha, local ? 5 : 1],
  );
  s.receipts = receipts.rows.map((last) => ({
    id: last.numero,
    i: indice(last.local_id),
    status: last.estado,
    paid: last.estado === 'ok' ? last.detalle.paid : null,
    ...(last.detalle?.promo && { offerId: last.detalle.offerId ?? promoId, promo: last.detalle.promo }),
  }));
  if (!local) {
    const rows = (
      await tx.query(
        "SELECT numero,ed,local_id,detalle FROM piloto.feria_turnos WHERE cliente_id=$1 AND estado='ok' ORDER BY numero DESC",
        [key],
      )
    ).rows;
    const records = rows.map((t) => ({ numero: t.numero, ed: t.ed, i: indice(t.local_id), ...t.detalle }));
    s.history = records.map(({ numero, ed, i, paid, used, credito, promo, offerId }) => ({
      numero,
      ed,
      i,
      paid,
      used,
      credito,
      promo,
      ...(promo && { offerId: offerId ?? promoId }),
    }));
  }
  return s;
}

async function atender({ db, actor, datos: a, reloj, acreditar, ed }) {
  return db.transaction(async (tx) => {
    const revisar =
      a ||
      (await uno(tx, 'SELECT 1 FROM piloto.feria_contratos WHERE proxima_revision<=$1 LIMIT 1', [
        diaLocal(reloj()),
      ]));
    const c = await uno(
      tx,
      'SELECT ed,rate,closed FROM piloto.feria_config FOR ' + (revisar ? 'UPDATE' : 'SHARE'),
    );
    const now = reloj();
    if (revisar) await avanzarCobros(tx, now);
    await comprobarInvitado(tx, actor, now);
    if (!a) return estado(tx, actor, c, now, ed);
    const local = actor.local_id,
      visitor = (actor.guest || !!actor.dni || !!actor.acceso) && !local && !actor.admin;
    const { kind, i, id } = a;
    const expires = new Date(+now + 300000);
    await tx.query(
      "UPDATE piloto.feria_turnos SET estado='cancel',fin=vence WHERE " + activos + ' AND vence<=$1',
      [now],
    );
    vigente(a.ed === c.ed);
    if (kind !== 'next' && kind !== 'plan') exigir(!c.closed, 409, 'La edición está cerrada.');
    const libre = async (puestoId) => {
      const q = await uno(
        tx,
        'SELECT 1 FROM piloto.feria_turnos WHERE ' + activos + (puestoId ? ' AND local_id=$1' : ''),
        puestoId ? [puestoId] : [],
      );
      exigir(!q, 409, 'Hay turnos pendientes. Terminalos antes de hacer este cambio.');
    };
    const auditar = (valor) =>
      tx.query('INSERT INTO piloto.feria_eventos(actor,ed,fecha,accion,valor) VALUES($1,$2,$3,$4,$5)', [
        actor.id,
        c.ed,
        now,
        kind,
        String(valor),
      ]);
    const tienda = async (beneficio = promoId) => {
      exigir(Number.isInteger(i) && base[i], 400, 'Elegí un puesto.');
      exigir(esBeneficio(beneficio), 400, 'Elegí un beneficio válido.');
      const p = await uno(
        tx,
        'SELECT l.activo,b.suspendido,p.* FROM piloto.locales l JOIN piloto.promociones p ON l.id=p.local_id JOIN piloto.feria_contratos b ON b.local_id=l.id WHERE l.id=$1 AND p.id=$2',
        [puesto(i), beneficio],
      );
      vigente(p);
      exigir(p.activo && !p.suspendido, 409, 'El puesto está en pausa.');
      return p;
    };
    switch (kind) {
      case 'plan': {
        permiso(esSuperadmin(actor));
        exigir(Number.isInteger(i) && base[i], 400, 'Elegí un puesto.');
        await auditar(await cambiarPlan(tx, now, puesto(i), a));
        break;
      }
      case 'next':
      case 'close':
      case 'rate':
      case 'active': {
        permiso(actor.admin);
        if (kind === 'active') {
          exigir(Number.isInteger(i) && base[i] && typeof a.active === 'boolean', 400, 'Revisá el puesto.');
          await libre(puesto(i));
          vigente(
            await uno(
              tx,
              'UPDATE piloto.locales SET activo=$2,revision=revision+1 WHERE id=$1 AND activo<>$2 RETURNING id',
              [puesto(i), a.active],
            ),
          );
          await auditar(puesto(i) + ' ' + a.active);
        } else {
          await libre();
          if (kind === 'rate') {
            exigir(Number.isInteger(a.rate) && a.rate >= 0 && a.rate <= 10, 400, 'Aporte inválido.');
            vigente(a.previous === c.rate);
            await tx.query('UPDATE piloto.feria_config SET rate=$1', [a.rate]);
          } else {
            vigente(c.closed === (kind === 'next'));
            await tx.query(
              kind === 'next'
                ? 'UPDATE piloto.feria_config SET ed=ed+1,closed=false'
                : 'UPDATE piloto.feria_config SET closed=true',
            );
          }
          await auditar(kind === 'rate' ? a.rate : c.ed);
        }
        break;
      }
      case 'offer': {
        permiso(local && actor.gestiona_promociones && i === actor.punto - 1);
        exigir(
          typeof a.title === 'string' &&
            a.title.trim().length >= 2 &&
            a.title.trim().length <= 32 &&
            Number.isInteger(a.cost) &&
            a.cost >= 1 &&
            a.cost <= 50 &&
            typeof a.offer === 'boolean' &&
            (a.create === undefined || typeof a.create === 'boolean') &&
            (!a.create || a.offerId === undefined),
          400,
          'Revisá título y cantidad de sellos.',
        );
        await libre(local);
        const p = await tienda(a.offerId);
        const beneficio = a.create ? randomUUID() : p.id;
        const valores = [local, beneficio, a.title.trim(), a.cost, a.offer];
        if (a.create) {
          const { cantidad } = await uno(
            tx,
            'SELECT count(*)::int AS cantidad FROM piloto.promociones WHERE local_id=$1',
            [local],
          );
          exigir(
            cantidad < maxBeneficios,
            409,
            'Cada puesto admite hasta ' + maxBeneficios + ' beneficios. Podés editar uno existente.',
          );
          await tx.query(
            "INSERT INTO piloto.promociones(local_id,id,titulo,sellos,activa,detalle) VALUES($1,$2,$3,$4,$5,'')",
            valores,
          );
        } else {
          vigente(a.revision === p.revision);
          await tx.query(
            'UPDATE piloto.promociones SET titulo=$3,sellos=$4,activa=$5,revision=revision+1 WHERE local_id=$1 AND id=$2',
            valores,
          );
        }
        if (a.photo !== undefined) await guardarFoto(tx, local, beneficio, a.photo);
        await auditar(local + ' ' + beneficio + ' ' + (a.create ? 1 : p.revision + 1));
        break;
      }
      case 'join': {
        permiso(visitor);
        // Un cliente anterior puede pedir una promoción por su revisión o entrar sin canjear.
        const want = a.intent === 'promo' || a.want === true;
        exigir(want || a.offerId === undefined, 400, 'Revisá la opción elegida.');
        const p = await tienda(a.offerId);
        const n = a.n === undefined ? (a.want === true ? p.sellos : 0) : a.n;
        const intent = intencion(n, want);
        exigir(
          (a.intent === undefined || a.intent === intent) &&
            (a.want === undefined || a.want === want) &&
            (a.promo === undefined || a.promo === want),
          400,
          'Revisá la cantidad de sellos y la opción elegida.',
        );
        if (want) {
          vigente(p.activa && a.revision === p.revision);
          exigir(n === p.sellos, 400, 'Revisá la cantidad de sellos de la promoción.');
        }
        validarSeleccion(n, n ? await saldoCliente(tx, actor.id) : 0, c.rate);
        if (!n) await exigirCupo(tx, now, puesto(i), 1);
        exigir(
          !(await uno(tx, 'SELECT 1 FROM piloto.feria_turnos WHERE cliente_id=$1 AND ' + activos, [
            actor.id,
          ])),
          409,
          'Ya tenés un turno en curso.',
        );
        await tx.query(
          `INSERT INTO piloto.feria_turnos(ed,cliente_id,local_id,estado,want,creado,vence,intent,sellos_elegidos,detalle)
           VALUES($1,$2,$3,'wait',$4,$5,$6,$7,$8,$9)`,
          [
            c.ed,
            actor.id,
            puesto(i),
            want,
            now,
            expires,
            intent,
            n,
            want ? JSON.stringify({ offerId: p.id, promo: p.titulo, revision: p.revision }) : null,
          ],
        );
        break;
      }
      case 'select':
      case 'request':
      case 'approve':
      case 'cancel': {
        permiso(kind === 'request' ? local : kind === 'cancel' ? visitor || local : visitor);
        exigir(Number.isInteger(id) && id > 0 && id <= 2147483647, 400, 'Turno inválido.');
        const t = await uno(
          tx,
          'SELECT t.*,' +
            saldoSQL +
            ' AS saldo FROM piloto.feria_turnos t WHERE numero=$1 AND ' +
            (local ? 'local_id' : 'cliente_id') +
            '=$2 FOR UPDATE',
          [id, local || actor.id],
        );
        permiso(t);
        vigente(['wait', 'approve'].includes(t.estado) && t.ed === c.ed && +new Date(t.vence) > +now);
        if (kind === 'cancel') {
          await tx.query("UPDATE piloto.feria_turnos SET estado='cancel', fin=$2 WHERE numero=$1", [id, now]);
          break;
        }
        vigente(i === indice(t.local_id));
        const p = await tienda(t.detalle?.offerId);
        const n = t.sellos_elegidos;
        if (kind === 'select') {
          vigente(t.estado === 'wait');
          exigir(!t.want, 409, 'La promoción tiene una cantidad fija de sellos.');
          validarCantidad(a.previous);
          exigir(a.previous === n, 409, 'Ya cambió la cantidad de sellos. Revisá tu selección.');
          validarSeleccion(a.n, Number(t.saldo), c.rate);
          if (!a.n) await exigirCupo(tx, now, t.local_id, 1);
          await tx.query('UPDATE piloto.feria_turnos SET sellos_elegidos=$2, intent=$3 WHERE numero=$1', [
            id,
            a.n,
            intencion(a.n, false),
          ]);
          break;
        }
        validarSeleccion(n, Number(t.saldo), c.rate);
        const promo = t.want;
        if (promo) {
          vigente(
            p.activa &&
              p.sellos === n &&
              t.detalle?.revision === p.revision &&
              t.detalle.offerId === p.id &&
              t.detalle.promo === p.titulo,
          );
          // La identidad la fija el visitante al tomar el turno. No la elige la caja por el precio.
          vigente(a.offerId === undefined ? kind === 'approve' || p.id === promoId : a.offerId === p.id);
          if (kind === 'approve' && a.revision !== undefined) vigente(a.revision === p.revision);
        } else vigente(a.offerId === undefined);
        if (kind === 'request') {
          vigente(t.estado === 'wait');
          validarCantidad(a.n);
          exigir(
            a.n === n && (a.promo === undefined ? !promo : a.promo === promo),
            409,
            'La selección del cliente cambió. Revisá los sellos antes de pedir confirmación.',
          );
          if (promo) vigente(a.revision === p.revision && (a.price === undefined || a.price === n * S));
          const price = promo ? n * S : a.price;
          validarImporte(price, n);
          const paid = price - n * S;
          const amounts = monto(paid, c.rate);
          exigir(n || amounts.credito, 400, 'La operación debe sumar crédito o canjear sellos.');
          await exigirCupo(tx, now, t.local_id, amounts.credito, null, n * S);
          const detalle = {
            price,
            n,
            paid,
            used: n * S,
            earn: amounts.credito > 0,
            rate: c.rate,
            ...amounts,
            promo: promo ? p.titulo : '',
            revision: promo ? p.revision : null,
            ...(promo && { offerId: p.id }),
          };
          await tx.query(
            "UPDATE piloto.feria_turnos SET estado='approve',caja_id=$2,detalle=$3,vence=$4 WHERE numero=$1",
            [id, actor.id, JSON.stringify(detalle), expires],
          );
        } else {
          vigente(t.estado === 'approve');
          const d = t.detalle,
            staff = { id: t.caja_id, local_id: t.local_id, punto: i + 1 };
          vigente(d.n === n && !!d.promo === promo && (a.n === undefined || a.n === n));
          validarImporte(d.price, n);
          vigente(d.used === n * S && d.paid === d.price - d.used && (!promo || d.price === d.used));
          const calculo = monto(d.paid, c.rate);
          vigente(
            d.rate === c.rate &&
              d.credito === calculo.credito &&
              d.aporte === calculo.aporte &&
              d.comision === 0,
          );
          await exigirCupo(tx, now, t.local_id, d.credito, id, d.used);
          const ticket = { tipo: 'Ticket', numero: id, punto: i + 1 };
          if (d.n)
            await confirmarCanjeQr(
              tx,
              actor,
              {
                ...ticket,
                local_id: t.local_id,
                caja_id: t.caja_id,
                promo_id: d.promo ? d.offerId : null,
                revision: d.revision,
                titulo: d.promo || 'Descuento',
                detalle: '',
                sellos: d.n,
                importe: d.used,
                creado: t.creado,
                vence: t.vence,
                total: d.promo ? null : d.price,
              },
              () => now,
            );
          if (d.credito)
            await acreditar(
              tx,
              staff,
              { ...ticket, clienteId: actor.id, pagado: d.paid, emitido: now.toISOString() },
              now,
              now,
              (paid) => monto(paid, d.rate),
              actor.guest ? 'invitado' : actor.acceso ? 'cuenta' : 'dni',
            );
          await tx.query("UPDATE piloto.feria_turnos SET estado='ok',fin=$2,periodo=$3 WHERE numero=$1", [
            id,
            now,
            periodo(now),
          ]);
        }
        break;
      }
      default:
        permiso(false);
    }
    return { ok: true };
  });
}
export const feria = {
  alta,
  atender,
  iniciar,
  identificar,
  acceso,
  rutasAcceso,
  perfil,
  duracion,
  foto: leerFoto,
  cobros,
};
