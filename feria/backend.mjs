import { randomUUID } from 'node:crypto';
import { digest, nuevaClave } from '../server/accesos.mjs';
import {
  esquemaInvitados,
  datosVisitante,
  iniciar,
  identificar,
  registrar,
  duracion,
  comprobarInvitado,
} from './invitados.mjs';
import { exigir } from '../server/error-api.mjs';
import { confirmarCanjeQr } from '../server/canjes.mjs';
import { base, no, S, monto, stats } from './modelo.mjs';

const puesto = (i) => 'p' + no(i);
const promoId = 'feria';
const rol = (a) =>
  a.admin ? 'Organización' : a.local_id ? (a.gestiona_promociones ? 'Responsable' : 'Caja') : 'Visitante';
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
  return cuentas.map((a) => ({ ...a, rol: rol(a), clave: nuevaClave() }));
}
export async function instalar(db, usuarios) {
  await db.transaction(async (tx) => {
    for (const sql of [
      esquemaInvitados,
      'CREATE TABLE IF NOT EXISTS piloto.feria_config(unica boolean PRIMARY KEY DEFAULT true CHECK(unica),ed int NOT NULL DEFAULT 1,rate int NOT NULL DEFAULT 5 CHECK(rate BETWEEN 0 AND 10), closed boolean NOT NULL DEFAULT false)',
      'INSERT INTO piloto.feria_config DEFAULT VALUES ON CONFLICT DO NOTHING',
      "CREATE TABLE IF NOT EXISTS piloto.feria_turnos(numero int GENERATED ALWAYS AS IDENTITY PRIMARY KEY, ed int NOT NULL,cliente_id text NOT NULL REFERENCES piloto.cuentas(id),local_id text NOT NULL REFERENCES piloto.locales(id),caja_id text REFERENCES piloto.cuentas(id),estado text NOT NULL CHECK(estado IN ('wait','approve','cancel','ok')),want boolean NOT NULL,creado timestamptz NOT NULL, vence timestamptz NOT NULL, fin timestamptz, detalle jsonb)",
      "ALTER TABLE piloto.feria_turnos ADD COLUMN IF NOT EXISTS intent text CHECK (intent IN ('earn','redeem','promo'))",
      "CREATE UNIQUE INDEX IF NOT EXISTS feria_activo ON piloto.feria_turnos(cliente_id) WHERE estado IN ('wait','approve')",
      'CREATE INDEX IF NOT EXISTS feria_puesto ON piloto.feria_turnos(local_id,ed,numero)',
      'CREATE INDEX IF NOT EXISTS feria_persona ON piloto.feria_turnos(cliente_id,numero)',
      'CREATE TABLE IF NOT EXISTS piloto.feria_eventos(actor text REFERENCES piloto.cuentas(id), ed int NOT NULL, fecha timestamptz NOT NULL, accion text NOT NULL, valor text)',
    ])
      await tx.query(sql);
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
async function estado(tx, actor, c, fecha, ed) {
  const shops = (
    await tx.query(
      'SELECT l.nombre AS name,l.rubro AS type,l.activo AS active,p.titulo AS title,p.activa AS offer,p.sellos AS cost,p.revision FROM piloto.locales l JOIN piloto.promociones p ON p.local_id=l.id WHERE p.id=$1 ORDER BY l.punto',
      [promoId],
    )
  ).rows;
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
      ...rest,
      rows: rows.map(({ i, name, active, visits, paid, aporte, used, neto }) => ({
        i,
        name,
        active,
        visits,
        paid,
        aporte,
        used,
        neto,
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
  if (local) s.i = actor.punto - 1;
  else s.credit = await saldoCliente(tx, key);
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
    intent: t.intent ?? (t.want ? 'promo' : null),
    want: t.want,
    end: +new Date(t.vence),
    available: Math.floor(Number(t.saldo) / S),
    ...t.detalle,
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
  }));
  if (!local || actor.gestiona_promociones) {
    const rows = (
      await tx.query(
        'SELECT numero,ed,local_id,detalle FROM piloto.feria_turnos t WHERE ' +
          scope +
          " AND estado='ok' " +
          (local ? 'AND ed=$2' : '') +
          ' ORDER BY numero DESC',
        local ? [key, c.ed] : [key],
      )
    ).rows;
    const records = rows.map((t) => ({ numero: t.numero, ed: t.ed, i: indice(t.local_id), ...t.detalle }));
    if (local) s.mine = stats({ ...s, tx: records }).rows[s.i];
    else
      s.history = records.map(({ numero, ed, i, paid, used, credito, promo }) => ({
        numero,
        ed,
        i,
        paid,
        used,
        credito,
        promo,
      }));
  }
  return s;
}

async function atender({ db, actor, datos: a, reloj, acreditar, ed }) {
  return db.transaction(async (tx) => {
    const c = await uno(tx, 'SELECT ed,rate,closed FROM piloto.feria_config FOR ' + (a ? 'UPDATE' : 'SHARE'));
    const now = reloj();
    await comprobarInvitado(tx, actor, now);
    if (!a) return estado(tx, actor, c, now, ed);
    const local = actor.local_id,
      visitor = (actor.guest || !!actor.dni) && !local && !actor.admin;
    const { kind, i, id } = a;
    const expires = new Date(+now + 300000);
    await tx.query(
      "UPDATE piloto.feria_turnos SET estado='cancel',fin=vence WHERE " + activos + ' AND vence<=$1',
      [now],
    );
    vigente(a.ed === c.ed);
    if (kind !== 'next') exigir(!c.closed, 409, 'La edición está cerrada.');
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
    const tienda = async () => {
      exigir(Number.isInteger(i) && base[i], 400, 'Elegí un puesto.');
      const p = await uno(
        tx,
        'SELECT l.activo,p.* FROM piloto.locales l JOIN piloto.promociones p ON l.id=p.local_id WHERE l.id=$1 AND p.id=$2',
        [puesto(i), promoId],
      );
      exigir(p?.activo, 409, 'El puesto está en pausa.');
      return p;
    };
    switch (kind) {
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
        await libre(local);
        const p = await tienda();
        vigente(a.revision === p.revision);
        exigir(
          typeof a.title === 'string' &&
            a.title.trim().length >= 2 &&
            a.title.trim().length <= 32 &&
            Number.isInteger(a.cost) &&
            a.cost >= 1 &&
            a.cost <= 50 &&
            typeof a.offer === 'boolean',
          400,
          'Revisá título y cantidad de sellos.',
        );
        await tx.query(
          'UPDATE piloto.promociones SET titulo=$2,sellos=$3,activa=$4,revision=revision+1 WHERE local_id=$1 AND id=$5',
          [local, a.title.trim(), a.cost, a.offer, promoId],
        );
        await auditar(local + ' ' + (p.revision + 1));
        break;
      }
      case 'join': {
        permiso(visitor);
        const p = await tienda();
        // Los clientes anteriores solo indicaban si elegían la promoción (want).
        const { intent } = a;
        const want = intent === undefined ? a.want === true : intent === 'promo';
        exigir(
          (intent === undefined || ['earn', 'redeem', 'promo'].includes(intent)) &&
            (a.want === undefined || a.want === want),
          400,
          'Elegí si querés sumar o usar sellos.',
        );
        if (want) vigente(p.activa && a.revision === p.revision);
        if (intent === 'earn') exigir(c.rate > 0, 409, 'En este momento solo podés usar sellos.');
        if (intent === 'redeem' || intent === 'promo') {
          const necesarios = want ? p.sellos : 1;
          exigir(
            (await saldoCliente(tx, actor.id)) >= necesarios * S,
            409,
            want ? 'No tenés suficientes sellos para esa promoción.' : 'Todavía no tenés un sello para usar.',
          );
        }
        exigir(
          !(await uno(tx, 'SELECT 1 FROM piloto.feria_turnos WHERE cliente_id=$1 AND ' + activos, [
            actor.id,
          ])),
          409,
          'Ya tenés un turno en curso.',
        );
        await tx.query(
          "INSERT INTO piloto.feria_turnos(ed,cliente_id,local_id,estado,want,creado,vence,intent) VALUES($1,$2,$3,'wait',$4,$5,$6,$7)",
          [c.ed, actor.id, puesto(i), want, now, expires, intent ?? null],
        );
        break;
      }
      case 'request':
      case 'approve':
      case 'cancel': {
        permiso(kind === 'request' ? local : kind === 'approve' ? visitor : visitor || local);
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
        const p = await tienda();
        if (kind === 'request') {
          vigente(t.estado === 'wait');
          const promo = a.promo === true;
          if (promo) vigente(p.activa && a.revision === p.revision);
          const n = promo ? p.sellos : a.n,
            price = promo ? n * S : a.price;
          // Para turnos de la nueva pantalla respetar el tipo de operación elegido.
          if (t.intent === 'earn') exigir(!promo && n === 0, 400, 'El visitante eligió sumar sin canjear.');
          if (t.intent === 'redeem' || t.intent === 'promo')
            exigir(n > 0, 400, 'El visitante eligió usar sellos.');
          exigir(
            Number.isInteger(price) &&
              price > 0 &&
              price <= 999999999 &&
              Number.isInteger(n) &&
              n >= 0 &&
              n * S <= price &&
              n * S <= Number(t.saldo),
            400,
            'Revisá el importe y los sellos disponibles.',
          );
          const paid = price - n * S,
            earn = !!(paid && a.earn === true && c.rate);
          const amounts = monto(earn ? paid : 0, c.rate);
          exigir(n || amounts.credito, 400, 'La operación debe sumar crédito o canjear sellos.');
          const detalle = {
            price,
            n,
            paid,
            used: n * S,
            earn,
            rate: c.rate,
            ...amounts,
            promo: promo ? p.titulo : '',
            revision: promo ? p.revision : null,
          };
          await tx.query(
            "UPDATE piloto.feria_turnos SET estado='approve',caja_id=$2,detalle=$3,vence=$4 WHERE numero=$1",
            [id, actor.id, JSON.stringify(detalle), expires],
          );
        } else {
          vigente(t.estado === 'approve');
          const d = t.detalle,
            staff = { id: t.caja_id, local_id: t.local_id, punto: i + 1 };
          const ticket = { tipo: 'Ticket', numero: id, punto: i + 1 };
          if (d.n)
            await confirmarCanjeQr(
              tx,
              actor,
              {
                ...ticket,
                local_id: t.local_id,
                caja_id: t.caja_id,
                promo_id: d.promo ? promoId : null,
                revision: d.revision,
                titulo: d.promo || 'Descuento',
                detalle: '',
                sellos: d.n,
                importe: d.used,
                creado: t.creado,
                vence: t.vence,
                total: d.promo ? null : d.price,
              },
              reloj,
            );
          if (d.credito)
            await acreditar(
              tx,
              staff,
              { ...ticket, clienteId: actor.id, pagado: d.paid, emitido: now.toISOString() },
              now,
              now,
              (paid) => monto(paid, d.rate),
              actor.guest,
            );
          await tx.query("UPDATE piloto.feria_turnos SET estado='ok',fin=$2 WHERE numero=$1", [id, now]);
        }
        break;
      }
      default:
        permiso(false);
    }
    return { ok: true };
  });
}
export const feria = { alta, atender, iniciar, identificar, registrar, duracion };
