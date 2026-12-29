import { test } from 'node:test';
import assert from 'node:assert/strict';
import { abrirBase } from '../db.mjs';
import { servidor } from '../../feria/piloto.mjs';
import { instalar, accesos } from '../../feria/backend.mjs';

async function entornoFeria(t) {
  const db = await abrirBase({ memoria: true });
  let now = Date.now();
  const app = servidor(db, '', { reloj: () => new Date(now) });
  t.after(async () => {
    app.close();
    await db.close();
  });
  const cuentas = accesos();
  await instalar(db, cuentas);
  await new Promise((r) => app.listen(0, '127.0.0.1', r));
  const origin = 'http://127.0.0.1:' + app.address().port + '/api/';
  const cookies = {};
  async function api(user, body, status = 200, path = 'feria') {
    const res = await fetch(origin + path, {
      headers: { 'Content-Type': 'application/json', cookie: cookies[user] || '' },
      method: body ? 'POST' : 'GET',
      body: body ? JSON.stringify({ ed: 1, ...body }) : undefined,
    });
    const data = await res.json();
    if (res.headers.has('set-cookie')) cookies[user] = res.headers.get('set-cookie').split(';')[0];
    if (status) assert.equal(res.status, status, user + ' ' + path + ' ' + body?.kind + ' ' + data.error);
    return status ? data : res.status;
  }
  const o = 'organizacion',
    v = 'v1',
    b = 'v2',
    c = 'p01c',
    r = 'p01r',
    d = 'p02c';
  await api(v, null, 401);
  for (const id of [v, b, c, d, r, o])
    await api(id, { clave: cuentas.find((a) => a.id === id).clave }, 200, 'ingresar');
  return { db, cuentas, api, v, b, c, d, r, o, avanzar: (ms) => (now += ms) };
}

test('Feria · la elección del visitante llega a caja y solo su aprobación afecta el saldo', async (t) => {
  const { api, v, c, r, o, d } = await entornoFeria(t);
  const join = { kind: 'join', i: 0 };
  for (const intent of ['otro', false, null, ['earn']]) await api(v, { ...join, intent }, 400);
  await api(v, { ...join, intent: 'earn', want: true }, 400);
  await api(v, { ...join, intent: 'redeem' }, 400);
  await api(v, { ...join, n: 1 }, 409);
  await api(v, { ...join, intent: 'promo', n: 4, revision: 1 }, 409);
  await api(v, { ...join, want: true, revision: 1 }, 409);
  await api(o, { kind: 'rate', rate: 0, previous: 5 });
  await api(v, { ...join, intent: 'earn' }, 409);
  assert.equal((await api(c)).queue.length, 0);
  await api(o, { kind: 'rate', rate: 5, previous: 0 });
  await api(v, { ...join, intent: 'earn' });
  const [turno] = (await api(c)).queue;
  assert.equal(turno.intent, 'earn');
  assert.equal(turno.n, 0);
  assert.equal(turno.want, false);
  assert.equal((await api(r)).queue[0].intent, 'earn');
  assert.equal((await api(d)).queue.length, 0);
  const compra = { kind: 'request', id: turno.id, i: 0, price: 3000000, n: 0, earn: true };
  await api(c, compra);
  assert.equal((await api(v)).queue[0].intent, 'earn');
  assert.equal((await api(v)).credit, 0);
  await api(v, { kind: 'approve', id: turno.id, i: 0 });
  assert.equal((await api(v)).credit, 135000);

  await api(v, { ...join, intent: 'promo', n: 4, revision: 1 }, 409); // Precio de cuatro sellos.
  await api(v, { ...join, i: 1, intent: 'promo', n: 2, revision: 2 }, 409);
  await api(v, { ...join, i: 1, intent: 'promo', n: 1, revision: 1 }, 400);
  await api(v, { ...join, i: 1, intent: 'promo', n: 2, revision: 1 });
  const [promo] = (await api(d)).queue;
  assert.equal(promo.intent, 'promo');
  assert.equal(promo.want, true);
  assert.equal(promo.n, 2);
  await api(v, { kind: 'select', id: promo.id, i: 1, previous: 2, n: 1 }, 409);
  const pedir = { ...compra, id: promo.id, i: 1, price: 100000, n: 2 };
  await api(d, pedir, 409);
  await api(d, { ...pedir, promo: true, revision: 2 }, 409);
  await api(d, { ...pedir, promo: true, revision: 1, n: 1 }, 409);
  await api(d, { ...pedir, promo: true, revision: 1, price: 1 }, 409);
  await api(d, { ...pedir, promo: true, revision: 1 });
  await api(v, { kind: 'cancel', id: promo.id });

  await api(v, { ...join, i: 1, intent: 'redeem', n: 1 });
  const [canje] = (await api(d)).queue;
  assert.equal(canje.intent, 'redeem');
  assert.equal(canje.want, false);
  await api(d, { ...compra, id: canje.id, i: 1 }, 409);
  await api(d, { ...compra, id: canje.id, i: 1, n: 1 });
  const pendiente = await api(v);
  assert.equal(pendiente.queue[0].intent, 'redeem');
  assert.equal(pendiente.queue[0].n, 1);
  assert.equal(pendiente.credit, 135000);
  await api(v, { kind: 'cancel', id: canje.id });
  assert.equal((await api(v)).credit, 135000);
  await api(v, { ...join, intent: 'earn' });
  const [sumar] = (await api(c)).queue;
  await api(c, { ...compra, id: sumar.id, n: 1 }, 409);
  assert.equal((await api(v)).queue[0].stage, 'wait');
});

async function comprarParaCanjear(api, v, c) {
  await api(v, { kind: 'join', i: 0, n: 0 });
  const [{ id }] = (await api(c)).queue;
  await api(c, { kind: 'request', i: 0, id, price: 3000000, n: 0 });
  await api(v, { kind: 'approve', i: 0, id });
  assert.equal((await api(v)).credit, 135000);
}

test('Feria · el responsable publica, edita y pausa beneficios independientes de su puesto', async (t) => {
  const { db, cuentas, api, v, c, d, r, o } = await entornoFeria(t);
  const alta = { kind: 'offer', i: 0, create: true, title: 'Plato chico', cost: 2, offer: true };
  for (const actor of [c, d, v, o]) await api(actor, alta, 403);
  await api(r, { ...alta, i: 1 }, 403);
  await api(r, { ...alta, offerId: 'feria' }, 400);
  await api(r, { ...alta, cost: 0 }, 400);
  await api(r, alta);
  await api(r, { ...alta, title: 'Jarrón', offer: false });
  const [principal, jarron, plato] = (await api(r)).shops[0].offers;
  assert.equal(principal.id, 'feria');
  assert.equal(principal.title, 'Taza de gres');
  assert.equal(jarron.title, 'Jarrón');
  assert.notEqual(jarron.id, plato.id);
  assert.equal(plato.photo, null);
  assert.deepEqual((await api(v)).shops[0].offers, [principal, plato]);
  assert.deepEqual((await api(d)).shops[0].offers, [principal, plato]);
  const editar = {
    kind: 'offer', i: 0, title: 'Plato pintado', cost: 1, offer: false,
    offerId: plato.id, revision: plato.revision,
  };
  await api(r, editar);
  await api(r, editar, 409);
  await api(r, { ...editar, offerId: null }, 400);
  await api('p02r', { clave: cuentas.find((a) => a.id === 'p02r').clave }, 200, 'ingresar');
  await api('p02r', { ...editar, i: 1, revision: 2 }, 409);
  await instalar(db, cuentas);
  assert.deepEqual((await api(v)).shops[0].offers, [principal]);
  assert.deepEqual((await api(r)).shops[0].offers, [
    principal, jarron, { ...plato, title: editar.title, cost: 1, offer: false, revision: 2 },
  ]);
  await comprarParaCanjear(api, v, c);
  const join = { kind: 'join', i: 0, intent: 'promo', offerId: plato.id, revision: 2, n: 1 };
  await api(v, join, 409);
  await api(r, { ...editar, offer: true, revision: 2 });
  await api(v, join, 409);
  await api(v, { ...join, i: 1, revision: 3 }, 409);
  await api(v, { ...join, revision: 3, n: 2 }, 400);
  await api(v, { ...join, revision: 3, intent: 'redeem' }, 400);
  await api(r, { kind: 'offer', i: 0, offer: false, title: 'Taza reservada', cost: 2, revision: 1 });
  const visible = (await api(v)).shops[0];
  assert.equal(visible.offer, false);
  assert.equal(visible.title, undefined);
  assert.deepEqual(visible.offers.map((oferta) => oferta.id), [plato.id]);
  await api(v, { ...join, revision: 3 });
  const [turno] = (await api(c)).queue;
  assert.equal(turno.promo, editar.title);
  assert.equal(turno.n, 1);
  await api(r, { ...editar, revision: 3 }, 409);
});

test('Feria · dos beneficios del mismo precio no se intercambian en caja, aprobación ni historial', async (t) => {
  const { db, cuentas, api, v, c, r } = await entornoFeria(t);
  await comprarParaCanjear(api, v, c);
  const alta = { kind: 'offer', i: 0, create: true, cost: 2, offer: true };
  await api(r, { ...alta, title: 'Cuenco' });
  await api(r, { ...alta, title: 'Mate' });
  const [, otro, elegido] = (await api(v)).shops[0].offers;
  const seleccion = { i: 0, n: 2, offerId: elegido.id, revision: elegido.revision };
  await api(v, { kind: 'join', intent: 'promo', ...seleccion });
  await instalar(db, cuentas);
  const [{ id, offerId, promo, revision }] = (await api(c)).queue;
  assert.deepEqual([offerId, promo, revision], [elegido.id, 'Mate', 1]);
  const pedir = { kind: 'request', id, promo: true, ...seleccion };
  await api(c, { ...pedir, offerId: otro.id }, 409);
  await api(c, { ...pedir, offerId: undefined }, 409);
  await api(c, { ...pedir, revision: 2 }, 409);
  await api(c, pedir);
  const [propuesta] = (await api(v)).queue;
  assert.deepEqual([propuesta.offerId, propuesta.promo, propuesta.used], [elegido.id, 'Mate', 100000]);
  const aprobar = { kind: 'approve', id, ...seleccion };
  await api(v, { ...aprobar, offerId: otro.id }, 409);
  await api(v, { ...aprobar, revision: 2 }, 409);
  await api(v, aprobar);
  await api(r, { ...alta, create: false, title: 'Otra pieza', offerId: elegido.id, revision: 1 });
  const { history, credit, receipts } = await api(v);
  assert.equal(credit, 35000);
  for (const operacion of [history[0], receipts[0], (await api(c)).receipts[0]])
    assert.deepEqual([operacion.offerId, operacion.promo], [elegido.id, 'Mate']);
  const { rows } = await db.query('SELECT promo_id,titulo,revision FROM piloto.canjes');
  assert.deepEqual(rows, [{ promo_id: elegido.id, titulo: 'Mate', revision: 1 }]);
});

test('Feria · dos altas simultáneas no superan el cupo y aún se puede editar', async (t) => {
  const { api, r } = await entornoFeria(t);
  const nuevo = (n) => ({ kind: 'offer', i: 0, create: true, cost: 1, offer: false, title: 'Pieza ' + n });
  for (let n = 2; n < 20; n++) await api(r, nuevo(n));
  const altas = await Promise.all([api(r, nuevo(20), 0), api(r, nuevo(21), 0)]);
  assert.deepEqual(altas.sort(), [200, 409]);
  await api(r, { kind: 'offer', i: 0, title: 'Taza grande', cost: 2, offer: true, revision: 1 });
  const { offers } = (await api(r)).shops[0];
  assert.equal(offers.length, 20);
  assert.equal(offers[0].title, 'Taza grande');
});

test('Feria · solo el visitante cambia la cantidad, sin extender el turno ni aceptar datos viejos', async (t) => {
  const { api, v, b, c, d, o, avanzar } = await entornoFeria(t);
  await comprarParaCanjear(api, v, c);
  const join = { kind: 'join', i: 1 };
  for (const n of [-1, 0.5, '1', false, null, [], 20000]) await api(v, { ...join, n }, 400);
  await api(v, { ...join, n: 3 }, 409);
  await api(v, { ...join, n: 1, intent: 'earn' }, 400);
  await api(v, { ...join, n: 2 });
  const [{ id, end, n }] = (await api(d)).queue;
  assert.equal(n, 2);
  const elegir = { kind: 'select', id, i: 1, previous: 2, n: 1 };
  const pedir = { kind: 'request', id, i: 1, price: 100000, n: 2 };
  for (const actor of [b, c, d, o]) await api(actor, elegir, 403);
  await api(v, { ...elegir, i: 0 }, 409);
  await api(v, { ...elegir, previous: '2' }, 400);
  await api(v, { ...elegir, n: 1.2 }, 400);
  await api(v, { ...elegir, n: 3 }, 409);
  await api(d, { ...pedir, promo: true, revision: 1 }, 409);
  await api(d, { ...pedir, n: undefined }, 400);
  await api(d, { ...pedir, price: 99999 }, 400);
  avanzar(20000);
  const cambios = await Promise.all([api(v, elegir, 0), api(v, elegir, 0)]);
  assert.deepEqual(cambios.sort(), [200, 409]);
  const [cambiado] = (await api(d)).queue;
  assert.equal(cambiado.id, id);
  assert.equal(cambiado.end, end);
  assert.equal(cambiado.n, 1);
  assert.equal(cambiado.available, 2);
  assert.match((await api(d, pedir, 409)).error, /selección/i);
  await api(d, { ...pedir, n: 1 });
  const aprobar = { kind: 'approve', i: 1, id };
  await api(v, { ...elegir, previous: 1, n: 0 }, 409);
  await api(v, { ...aprobar, n: 2 }, 409);
  assert.equal((await api(v)).credit, 135000);
  const aprobaciones = await Promise.all([api(v, aprobar, 0), api(v, aprobar, 0)]);
  assert.deepEqual(aprobaciones.sort(), [200, 409]);
  assert.equal((await api(v)).credit, 87250);
  await api(v, { ...elegir, previous: 1, n: 0 }, 409);
  await api(v, { ...join, n: 1 });
  const [siguiente] = (await api(v)).queue;
  avanzar(300001);
  await api(v, { ...elegir, id: siguiente.id, previous: 1, n: 0 }, 409);
  assert.equal((await api(d)).queue.length, 0);
});

test('Feria · un cambio de sellos y el pedido de confirmación simultáneos no se pisan', async (t) => {
  const { api, v, c, d } = await entornoFeria(t);
  await comprarParaCanjear(api, v, c);
  await api(v, { kind: 'join', i: 1, n: 0 });
  const [{ id }] = (await api(d)).queue;
  const [cambio, pedido] = await Promise.all([
    api(v, { kind: 'select', i: 1, id, n: 1, previous: 0 }, 0),
    api(d, { kind: 'request', i: 1, id, n: 0, price: 100000 }, 0),
  ]);
  assert.deepEqual([cambio, pedido].sort(), [200, 409]);
  const [{ stage, n }] = (await api(v)).queue;
  assert.deepEqual([stage, n], cambio === 200 ? ['wait', 1] : ['approve', 0]);
  assert.equal((await api(d)).queue[0].n, n);
  assert.equal((await api(v)).credit, 135000);
});

test('Feria · el servidor vuelve a comprobar el saldo al cotizar y al aprobar', async (t) => {
  const { db, api, v, c, d } = await entornoFeria(t);
  await comprarParaCanjear(api, v, c);
  await api(v, { kind: 'join', i: 1, n: 2 });
  const [{ id }] = (await api(d)).queue;
  const pedir = { kind: 'request', i: 1, id, price: 150000, n: 2 };
  // Simular en la base efímera un cambio de saldo externo a la fila de la feria.
  const saldo = (importe) =>
    db.query('UPDATE piloto.compras SET credito=$1, aporte=$1+comision WHERE cliente_id=$2', [importe, v]);
  await saldo(99999);
  await api(d, pedir, 409);
  assert.equal((await api(v)).queue[0].stage, 'wait');
  await saldo(135000);
  await api(d, pedir);
  await saldo(99999);
  await api(v, { kind: 'approve', i: 1, id }, 409);
  const estado = await api(v);
  assert.equal(estado.credit, 99999);
  assert.equal(estado.history.length, 1);
  assert.equal(estado.queue[0].stage, 'approve');
  assert.equal((await db.query('SELECT id FROM piloto.canjes')).rows.length, 0);
});

test('Feria · la caja no puede desactivar el crédito y solo suma la parte pagada en dinero', async (t) => {
  const { api, v, c, d, o } = await entornoFeria(t);
  async function operar(i, price, n, opciones = {}) {
    const caja = i === 0 ? c : d;
    await api(v, { kind: 'join', i, n });
    const [{ id }] = (await api(caja)).queue;
    await api(caja, { kind: 'request', i, id, price, n, ...opciones });
    const [propuesta] = (await api(v)).queue;
    await api(v, { kind: 'approve', i, id });
    const { paid, credito, aporte, comision } = propuesta;
    return [paid, credito, aporte, comision, (await api(v)).credit];
  }
  // Todos los importes están en centavos. La compra inicial genera dos sellos y $350 de avance.
  assert.deepEqual(await operar(0, 3000000, 0), [3000000, 135000, 150000, 15000, 135000]);
  assert.deepEqual(await operar(1, 100000, 1, { earn: false }), [50000, 2250, 2500, 250, 87250]);
  assert.deepEqual(await operar(1, 50000, 1, { earn: true }), [0, 0, 0, 0, 37250]);
  const { summary } = await api(o);
  assert.equal(summary.rows[1].neto, -97500);
  assert.equal(summary.fee, 15250);
});

test('Feria · al actualizar se conservan propuestas, compras y promociones, sin delegar el canje a la caja', async (t) => {
  const { db, cuentas, api, v, b, c, d } = await entornoFeria(t);
  await api(v, { kind: 'join', i: 0 });
  const [{ id }] = (await api(c)).queue;
  await api(c, { kind: 'request', id, i: 0, price: 3000000, n: 0 });
  await api(v, { kind: 'approve', id, i: 0 });
  await api(v, { kind: 'join', i: 1, want: true, revision: 1 });
  await api(b, { kind: 'join', i: 0, n: 0 });
  const [promo] = (await api(d)).queue;
  const [normal] = (await api(c)).queue;
  await db.query('ALTER TABLE piloto.feria_turnos DROP COLUMN sellos_elegidos, DROP COLUMN intent');
  await db.query("UPDATE piloto.feria_turnos SET detalle=NULL WHERE estado='wait'");
  await instalar(db, cuentas);
  await instalar(db, cuentas);
  assert.deepEqual((await api(c)).queue[0], normal);
  assert.deepEqual((await api(d)).queue[0], promo);
  await api(c, { kind: 'request', id: normal.id, i: 0, price: 50000, n: 1 }, 409);
  await api(d, { kind: 'request', id: promo.id, i: 1, n: 2, promo: true, revision: 1 });
  const [propuesta] = (await api(v)).queue;
  // La versión anterior permitía avisar que se quería canjear sin especificar cuántos sellos.
  await db.query('ALTER TABLE piloto.feria_turnos DROP COLUMN sellos_elegidos');
  await db.query("UPDATE piloto.feria_turnos SET intent='redeem' WHERE numero=$1", [normal.id]);
  await db.query("UPDATE piloto.feria_turnos SET detalle=detalle-'offerId' WHERE numero=$1", [promo.id]);
  await instalar(db, cuentas);
  await instalar(db, cuentas);
  assert.deepEqual((await api(v)).queue[0], propuesta);
  assert.equal((await api(c)).queue.length, 0);
  assert.equal((await api(b)).receipts[0].status, 'cancel');
  assert.equal((await api(v)).credit, 135000);
  await api(v, { kind: 'approve', id: promo.id, i: 1 });
  assert.equal((await api(v)).credit, 35000);
});

test('Feria multiusuario · permisos, canje cruzado, concurrencia y cierre', async (t) => {
  const { db, api, v, b, c, d, r, o, avanzar } = await entornoFeria(t);
  const alta = await api(
    'new',
    { dni: '12.345.678', nombre: 'Flor', admin: true, local_id: 'p01' },
    201,
    'feria/alta',
  );
  await api('new', { dni: '12345678', nombre: 'Otra' }, 409, 'feria/alta');
  await api('new', alta, 200, 'ingresar');
  assert.equal((await api('new')).role, 'Visitante');
  await api(o, {}, 404, 'compras');
  await api(c, { kind: 'offer', i: 0 }, 403);
  await api(r, { kind: 'offer', i: 1 }, 403);
  await api(r, { kind: 'offer', i: 0, offer: true, title: 'Taza', cost: 2, revision: 1 });
  await api(r, { kind: 'close' }, 403);
  await api(o, { kind: 'join', i: 0 }, 403);
  await api(v, { kind: 'rate', rate: 6 }, 403);
  await api(v, { kind: 'reset' }, 403);
  await api(v, { kind: 'join', i: 0 });
  await api(v, { kind: 'join', i: 1 }, 409);
  await api(o, { kind: 'close' }, 409);
  const state = await api(c),
    id = state.queue[0].id;
  assert.ok(!state.mine && !state.summary && !JSON.stringify(state).includes('11111111'));
  assert.equal((await api(d)).queue.length, 0);
  const req = { kind: 'request', id, i: 0, price: 3000000, n: 0, earn: true, rate: 10, credito: 123 };
  await api(d, req, 403);
  await api(v, req, 403);
  await api(c, req);
  await api(r, req, 409);
  const accept = { kind: 'approve', id, i: 0 };
  for (const who of [c, b, o]) await api(who, accept, 403);
  assert.equal((await api(v)).credit, 0);
  assert.deepEqual((await Promise.all([api(v, accept, 0), api(v, accept, 0)])).sort(), [200, 409]);
  assert.equal((await api(v)).credit, 135000);
  await api(v, { kind: 'join', i: 1, n: 1 });
  const id2 = (await api(d)).queue[0].id;
  await api(d, { ...req, i: 1, id: id2, n: 3 }, 409);
  await api(d, { ...req, i: 1, id: id2, n: 1, price: 100000 });
  await api(v, { ...accept, id: id2, i: 1 });
  assert.equal((await api(v)).credit, 87250);
  assert.equal((await api(r)).mine.neto, 150000);
  const org = await api(o);
  assert.ok(!JSON.stringify(org).includes('Mora') && !org.summary.tx);
  assert.equal(org.summary.rows[1].neto, -47500);
  assert.equal(org.summary.cross, 1);
  assert.equal(org.summary.fee, 15250);
  assert.equal((await db.query('SELECT count(*) AS n FROM piloto.movimientos_billetera')).rows[0].n, 3);
  await api(o, { kind: 'close' });
  await api(v, { kind: 'join', i: 0 }, 409);
  await api(o, { kind: 'next' });
  assert.equal((await api(v)).credit, 87250);
  assert.equal((await api(o, null, 200, 'feria?ed=1')).summary.count, 2);
  const act = (who, data, code = 200) => api(who, { ...data, ed: 2 }, code);
  await act(o, { kind: 'rate', rate: 3, previous: 5 });
  await act(v, { kind: 'join', i: 1 });
  const id3 = (await api(v)).queue[0].id;
  await act(d, { ...req, id: id3, i: 1 });
  await act(v, { ...accept, id: id3, i: 1 });
  assert.equal((await api(v)).credit, 168250);
  assert.equal((await api(o)).summary.repeat, 1);
  await act(v, { kind: 'join', i: 1, want: true, revision: 1 });
  const id4 = (await api(v)).queue[0].id;
  await act(d, { ...req, id: id4, i: 1, n: 2, price: 100000, promo: true, revision: 1 });
  await act(v, { ...accept, id: id4, i: 1 });
  assert.equal((await api(v)).credit, 68250);
  await act(b, { kind: 'join', i: 0 });
  const other = (await api(b)).queue[0].id;
  await act(c, { ...req, id: other });
  avanzar(301000);
  await act(b, { ...accept, id: other }, 409);
  assert.equal((await api(b)).credit, 0);
  await act(o, { kind: 'active', i: 0, active: false });
  await api(c, null, 401);
  await act(v, { kind: 'join', i: 0 }, 409);
  await api(v, {}, 200, 'salir');
  await api(v, null, 401);
});

test('Feria · quince puestos simultáneos y reapertura de la base en disco', async (t) => {
  const { mkdtemp, rm, realpath } = await import('node:fs/promises');
  const { tmpdir } = await import('node:os');
  const { join, dirname } = await import('node:path');
  const tmp = await realpath(tmpdir());
  const directorio = await mkdtemp(join(tmp, 'tucliente-feria-test-'));
  const usuarios = accesos();
  let db, app, origin;
  async function inicio() {
    db = await abrirBase({ url: '', directorio });
    await instalar(db, usuarios);
    app = servidor(db, '');
    await new Promise((ok) => app.listen(0, '127.0.0.1', ok));
    origin = 'http://127.0.0.1:' + app.address().port + '/api/';
  }
  async function parar() {
    if (app?.listening) await new Promise((ok) => app.close(ok));
    if (db) await db.close();
    db = null;
  }
  t.after(async () => {
    await parar();
    assert.equal(dirname(await realpath(directorio)), tmp);
    await rm(directorio, { recursive: true });
  });
  await inicio();
  function dispositivo() {
    let cookie = '';
    return async (body, ruta = 'feria') => {
      const resp = await fetch(origin + ruta, {
        headers: { cookie, 'Content-Type': 'application/json' },
        ...(body ? { method: 'POST', body: JSON.stringify({ ed: 1, ...body }) } : {}),
      });
      const r = await resp.json();
      assert.equal(resp.ok, true, r.error);
      if (resp.headers.has('set-cookie')) cookie = resp.headers.get('set-cookie').split(';')[0];
      return r;
    };
  }
  const visitantes = await Promise.all(
    usuarios
      .filter((a) => a.rol === 'Caja')
      .map(async (a, i) => {
        const v = dispositivo(),
          c = dispositivo();
        if (i % 2 === 0) {
          await v({}, 'feria/invitado');
        } else {
          const { clave } = await v({ nombre: 'Tilo', dni: String(33000000 + i) }, 'feria/alta');
          await v({ clave }, 'ingresar');
        }
        await c({ clave: a.clave }, 'ingresar');
        await v({ kind: 'join', i });
        const { queue } = await c();
        assert.equal(queue.length, 1);
        assert.equal(queue[0].i, i);
        const id = queue[0].id;
        await c({ kind: 'request', i, id, price: (i + 1) * 1000000, n: 0, earn: true });
        await v({ kind: 'approve', i, id });
        return v;
      }),
  );
  assert.equal(visitantes.length, 15);
  await visitantes[0]({ kind: 'join', i: 1, intent: 'earn' });
  await visitantes[1]({ kind: 'join', i: 0, n: 1 });
  await parar();
  await inicio();
  await Promise.all(
    visitantes.map(async (v, i) => {
      const s = await v();
      assert.equal(s.guest, i % 2 === 0);
      assert.equal(s.credit, (i + 1) * 45000);
      assert.equal(s.history.length, 1);
      assert.equal(s.history[0].i, i);
      if (i < 2) assert.equal(s.queue[0].intent, i === 0 ? 'earn' : 'redeem');
      if (i < 2) assert.equal(s.queue[0].n, i);
    }),
  );
});
