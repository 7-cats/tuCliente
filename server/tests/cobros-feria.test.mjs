import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdtemp, realpath, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { accesos, instalar } from '../../feria/backend.mjs';
import { revisarCobros } from '../../feria/cobros.mjs';
import { servidor } from '../../feria/piloto.mjs';
import { abrirBase } from '../db.mjs';

const red = 'superadmin';
const responsable = 'p01r';
const cobros = 'feria/cobros';

// Todas las solicitudes pasan por el servidor con la lista de rutas de producción.
// Incluso para reiniciar en disco se excluye la URL externa de PostgreSQL.
async function entorno(t, disco = false) {
  const raiz = await realpath(tmpdir());
  const directorio = disco ? await mkdtemp(join(raiz, 'tucliente-cobros-')) : undefined;
  const usuarios = accesos();
  const cookies = new Map();
  let hora = '2026-12-02T12:00:00-03:00';
  const reloj = () => new Date(hora);
  let app, db, url;
  async function iniciar() {
    db = await abrirBase({ url: '', memoria: !disco, directorio });
    await instalar(db, usuarios, reloj());
    app = servidor(db, null, { reloj, google: null });
    await new Promise((ok) => app.listen(0, '127.0.0.1', ok));
    url = 'http://127.0.0.1:' + app.address().port + '/api/';
  }
  async function parar() {
    if (app?.listening) await new Promise((ok) => app.close(ok));
    await db?.close();
    db = null;
    cookies.clear();
  }
  t.after(async () => {
    await parar();
    if (directorio) {
      assert.equal(dirname(await realpath(directorio)), raiz);
      await rm(directorio, { recursive: true });
    }
  });
  await iniciar();
  async function api(actor, datos, esperado = 200, ruta = cobros) {
    if (actor && !cookies.has(actor) && ruta !== 'ingresar') {
      const { clave } = usuarios.find((u) => u.id === actor);
      await api(actor, { clave }, 200, 'ingresar');
    }
    const res = await fetch(url + ruta, {
      headers: { 'Content-Type': 'application/json', cookie: cookies.get(actor) || '' },
      ...(datos && { method: 'POST', body: JSON.stringify(datos) }),
    });
    const texto = await res.text();
    if (esperado === null) return res.status;
    assert.equal(res.status, esperado, [actor, ruta, datos?.kind, res.status].join(' '));
    if (ruta === 'ingresar') cookies.set(actor, res.headers.get('set-cookie').split(';')[0]);
    return JSON.parse(texto);
  }
  return {
    api,
    corte: () => revisarCobros(db, reloj()),
    fecha(iso) {
      hora = iso;
      cookies.clear();
    },
    async reiniciar() {
      await parar();
      await iniciar();
    },
  };
}

const puesto = (estado, i = 0) => estado.rows.find((r) => r.i === i);
const cuota = (estado, i = 0) => puesto(estado, i).orders[0];
function accion(estado, kind, datos = {}, i = 0) {
  const { version, orders } = puesto(estado, i);
  return { i, version, ref: orders[0]?.ref || '', requestId: randomUUID(), kind, ...datos };
}
const pago = (id, amount, date = '2026-12-02') => ({ id, amount, date, observed: false });

function operacion(api) {
  return async (price, n = 0, confirmar = true, promo = false) => {
    const oferta = promo ? (await api('v1', null, 200, 'feria')).shops[0] : null;
    const turno = { ed: 1, i: 0, ...(promo && { want: true, revision: oferta.revision }) };
    if (oferta) n = oferta.cost;
    await api('v1', { ...turno, kind: 'join', n }, 200, 'feria');
    const { queue } = await api('p01c', null, 200, 'feria');
    const id = queue[0].id;
    await api(
      'p01c',
      { ...turno, id, n, promo, price: promo ? undefined : price, kind: 'request' },
      200,
      'feria',
    );
    const aceptar = (status) => api('v1', { i: 0, ed: 1, id, kind: 'approve' }, status, 'feria');
    return confirmar ? aceptar(200) : aceptar;
  };
}

test('Cobros · Tierra Roja, fin de mes argentino, cupo parcial y pausa de canje hasta regularizar', async (t) => {
  const { api, fecha, corte } = await entorno(t);
  const comprar = operacion(api);
  await comprar(8000000);
  await comprar(400000, 0, true, true);
  let s = await api(red, accion(await api(red), 'activate'));
  const reporte = async () => (await api(responsable, null, 200, 'feria')).monthly.rows[0];
  assert.equal((await reporte()).promoCount, 0);
  assert.equal((await reporte()).visits, 0);
  assert.equal((await reporte()).quota, 0);
  s = await api(red, accion(s, 'payment', pago('DICIEMBRE', 1000000)));
  await comprar(8000000);
  await comprar(200000, 4);
  const dic = await reporte();
  const estimado = puesto(await api(responsable)).forecast;
  assert.deepEqual(
    [estimado.period, estimado.price, estimado.discount, estimado.due],
    ['2027-01', 1000000, 200000, 800000],
  );
  assert.deepEqual([dic.issued, dic.used, dic.quota], [400000, 200000, 300000]);
  fecha('2027-01-01T02:59:40Z');
  const aceptar = await comprar(100000, 0, false);
  assert.equal(cuota(await api(red)).period, '2026-12');
  fecha('2027-01-01T03:00:00Z');
  await Promise.all([corte(), corte()]);
  await aceptar(409);
  s = await api(red);
  const e = cuota(s);
  assert.equal(puesto(s).orders.length, 2);
  assert.deepEqual(
    [e.period, e.expired, e.discount, e.charge, e.available],
    ['2027-01', 100000, 200000, 800000, 0],
  );
  s = await api(red, accion(s, 'payment', pago('ENERO-PARTE', 400000, s.today)));
  assert.equal(cuota(s).remaining, 400000);
  assert.equal((await reporte()).quota, 100000);
  fecha('2027-01-04T03:00:00Z');
  await corte();
  await corte();
  assert.equal(cuota(await api(responsable)).events.filter((e) => e.kind === 'upcoming').length, 1);
  fecha('2027-01-06T03:00:00Z');
  const cliente = () => api('v1', null, 200, 'feria');
  assert.equal((await cliente()).shops[0].active, false);
  const organizador = await api('organizacion', null, 200, 'feria');
  assert.equal(organizador.shops[0].active, false);
  assert.equal(organizador.shops[0].unavailable, true);
  assert.equal(organizador.monthly, undefined);
  const billetera = (await cliente()).credit;
  await api('v1', { kind: 'join', i: 0, ed: 1, n: 1 }, 409, 'feria');
  s = await api(red);
  assert.equal(puesto(s).suspended, true);
  assert.equal((await reporte()).quota, 0);
  s = await api(red, accion(s, 'payment', pago('ENERO-RESTO', 400000, s.today)));
  assert.equal((await reporte()).quota, 500000);
  assert.equal((await cliente()).credit, billetera);
  assert.equal((await cliente()).shops[0].active, true);
  fecha('2027-02-01T03:00:00Z');
  assert.equal(cuota(await api(red)).charge, 1000000);
});

test('Cobros · la baja conserva excedentes y el cambio de plan se aplica una vez al renovar', async (t) => {
  const { api, fecha } = await entorno(t);
  let s = await api(red, accion(await api(red), 'activate'));
  s = await api(red, accion(s, 'payment', pago('TR-ALTA', 1200000)));
  assert.equal(puesto(s).forecast.due, 800000);
  const programar = (plan) => api(red, accion(s, 'schedule', { plan }));
  s = await programar('feria');
  s = await programar('');
  assert.equal(puesto(s).scheduled, null);
  s = await programar('baja');
  assert.equal(puesto(s).forecast, null);
  fecha('2027-01-01T03:00:00Z');
  s = await api(red);
  assert.equal(puesto(s).enabled, false);
  assert.equal(puesto(s).retained, 200000);
  const mensual = (await api(red, null, 200, 'feria')).monthly;
  for (const mes of [mensual.history[0], mensual]) {
    assert.equal(mes.rows[0].renewalPrice, 0);
    assert.equal(mes.rows[0].carryOut, 200000);
  }
  s = await api(red, accion(s, 'activate'));
  assert.equal(cuota(s).charge, 800000);
  assert.equal(puesto(s).retained, 0);
  s = await api(red, accion(s, 'payment', pago('REACTIVAR', 800000, s.today)));
  s = await programar('feria');
  fecha('2027-02-01T03:00:00Z');
  s = await api(red);
  assert.deepEqual([cuota(s).plan, cuota(s).charge, puesto(s).scheduled], ['feria', 2100000, null]);
  assert.equal(puesto(s).orders[1].plan, 'inicial');
});

test('Cobros · sin multiplicar deuda en meses suspendidos, la regularización permite reactivar', async (t) => {
  const { api, fecha, corte } = await entorno(t);
  let s = await api(red, accion(await api(red), 'activate'));
  s = await api(red, accion(s, 'payment', pago('ALTA-INICIAL', 1000000)));
  fecha('2027-05-18T15:00:00Z');
  await corte();
  s = await api(red);
  assert.equal(puesto(s).orders.length, 2);
  assert.equal(cuota(s).period, '2027-01');
  assert.equal(cuota(s).overdue, true);
  await api(red, accion(s, 'activate'), 409);
  s = await api(red, accion(s, 'payment', pago('PAGO-TARDIO', 1150000, s.today)));
  assert.equal(puesto(s).retained, 150000);
  assert.equal(puesto(s).suspended, true);
  s = await api(red, accion(s, 'activate'));
  assert.deepEqual([cuota(s).charge, cuota(s).period, cuota(s).dueDate], [850000, '2027-05', s.today]);
  assert.equal(puesto(s).orders.length, 3);
});

test('Cobros HTTP · solo la red activa la cobranza y el responsable consulta y avisa por su puesto', async (t) => {
  const { api } = await entorno(t);
  await api(null, null, 401);
  const inicio = await api(red);
  assert.equal(inicio.rows.length, 15);
  assert.ok(inicio.rows.every((r) => !r.enabled && !r.orders.length));
  const alta = accion(inicio, 'activate');
  for (const rol of ['organizacion', 'p01c', 'v1']) {
    await api(rol, null, 403);
    await api(rol, { ...alta, requestId: randomUUID(), admin: true }, 403);
  }
  await api(responsable, { ...alta, requestId: randomUUID(), admin: true }, 403);
  const activa = await api(red, alta);
  assert.equal(puesto(activa).enabled, true);
  assert.equal(cuota(activa).first, true);
  assert.equal(cuota(activa).charge, 1000000);
  assert.equal(cuota(activa).remaining, 1000000);
  assert.equal(puesto(activa).suspended, true);
  const propia = await api(responsable);
  assert.deepEqual(
    propia.rows.map((r) => r.i),
    [0],
  );
  assert.equal(cuota(propia).ref, cuota(activa).ref);
  const otra = await api('p02r');
  assert.deepEqual(
    otra.rows.map((r) => r.i),
    [1],
  );
  assert.deepEqual(puesto(otra, 1).orders, []);
  const ajena = accion(activa, 'report', { note: 'Pago en otro puesto' });
  await api('p02r', ajena, 403);
  await api(responsable, accion(propia, 'payment', pago('TR-001', 1000000)), 403);
  await api(responsable, accion(propia, 'schedule', { plan: 'feria' }), 403);
  const aviso = await api(responsable, accion(propia, 'report', { note: 'Revisar TR-001' }));
  assert.equal(cuota(aviso).reported, true);
  assert.equal(cuota(aviso).paid, 0);
  assert.equal(cuota(aviso).remaining, 1000000);
  const recibido = await api(red);
  assert.equal(cuota(recibido).reported, true);
  await api(red, accion(recibido, 'reminder'), 409);
  await api(responsable, accion(aviso, 'report', { note: 'Ya avisé' }), 409);
  const cerrado = await api(red, accion(recibido, 'dismiss', { note: 'Sin movimiento aplicable' }));
  assert.equal(cuota(cerrado).reported, false);
  assert.equal(cuota(cerrado).remaining, 1000000);
});

test('Cobros HTTP · edición cerrada, seguimiento privado y conciliación parcial sobreviven al reinicio', async (t) => {
  const { api, reiniciar } = await entorno(t, true);
  await api(red, { kind: 'close', ed: 1 }, 200, 'feria');
  let s = await api(red, accion(await api(red), 'activate'));
  s = await api(red, accion(s, 'reminder'));
  const interno = 'Control interno de cobranza';
  s = await api(
    red,
    accion(s, 'follow', {
      result: 'Compromiso de pago',
      date: '2026-12-04',
      note: interno,
    }),
  );
  assert.equal(cuota(s).follow.date, '2026-12-04');
  assert.ok(JSON.stringify(cuota(s).events).includes(interno));
  const transferencia = { ...pago('TR-101', 400025), observed: true };
  s = await api(red, accion(s, 'payment', transferencia));
  assert.equal(cuota(s).payments[0].state, 'review');
  assert.equal(cuota(s).review, true);
  assert.equal(cuota(s).paid, 0);
  assert.equal(cuota(s).remaining, 1000000);
  const confirmar = { id: transferencia.id, note: 'Verificada en el extracto de ensayo' };
  await api(responsable, accion(s, 'verify', confirmar), 403);
  await api(red, accion(s, 'verify', { id: transferencia.id, note: ' ' }), 400);
  s = await api(red, accion(s, 'verify', confirmar));
  assert.equal(cuota(s).payments[0].state, 'applied');
  assert.equal(cuota(s).paid, 400025);
  assert.equal(cuota(s).remaining, 599975);
  await api(red, accion(s, 'verify', confirmar), 409);
  const historial = cuota(s);
  await reiniciar();
  s = await api(red);
  assert.deepEqual(cuota(s), historial);
  const local = cuota(await api(responsable));
  assert.equal(local.paid, historial.paid);
  assert.equal(local.remaining, historial.remaining);
  assert.equal(local.payments, undefined);
  assert.equal(local.follow, undefined);
  assert.ok(local.events.length > 0 && local.events.every((e) => !e.internal));
  assert.ok(!JSON.stringify(local).includes(interno));
  assert.ok(!JSON.stringify(local).includes(confirmar.note));
  s = await api(red, accion(s, 'payment', pago('TR-102', 599975)));
  assert.equal(cuota(s).remaining, 0);
  assert.equal(cuota(s).follow, null);
  assert.equal(puesto(s).suspended, false);
  assert.equal((await api(red, null, 200, 'feria')).closed, true);
  const reversion = { id: 'TR-102', note: 'Reversión según el extracto' };
  await api(responsable, accion(s, 'reverse', reversion), 403);
  s = await api(red, accion(s, 'reverse', reversion));
  assert.equal(cuota(s).paid, 400025);
  assert.equal(cuota(s).remaining, 599975);
  assert.equal(cuota(s).payments.find((p) => p.id === reversion.id).state, 'reversed');
  assert.equal(cuota(await api(responsable)).remaining, 599975);
});

test('Cobros HTTP · un reintento, dos operadores y una referencia repetida no duplican movimientos', async (t) => {
  const { api } = await entorno(t);
  let s = await api(red, accion(await api(red), 'activate'));
  const transferencia = pago('TR-201', 250000);
  for (const cambio of [
    { amount: 0 },
    { amount: -1 },
    { amount: 0.5 },
    { date: '2026-12-03' },
    { date: '2026-11-30' },
    { date: '2026-11-31' },
    { observed: 'false' },
  ]) {
    await api(red, accion(s, 'payment', { ...transferencia, ...cambio }), 400);
  }
  const orden = accion(s, 'payment', transferencia);
  s = await api(red, orden);
  const repetida = await api(red, orden);
  assert.deepEqual(puesto(repetida), puesto(s));
  await api(red, accion(s, 'payment', transferencia), 409);
  const paralelo = (id) => api(red, accion(s, 'payment', pago(id, 250000)), null);
  const resultados = await Promise.all([paralelo('TR-202'), paralelo('TR-203')]);
  assert.deepEqual(resultados.sort(), [200, 409]);
  s = await api(red);
  assert.equal(cuota(s).payments.length, 2);
  assert.equal(cuota(s).paid, 500000);
  assert.equal(cuota(s).remaining, 500000);
  s = await api(red, accion(s, 'activate', {}, 1));
  await api(red, accion(s, 'payment', { ...transferencia, id: 'tr-201' }, 1), 409);
  assert.equal(cuota(await api(red), 1).paid, 0);
});

test('Cobros HTTP · descartar un movimiento no acredita y un excedente cubre cuotas futuras una sola vez', async (t) => {
  const { api, fecha } = await entorno(t);
  let s = await api(red, accion(await api(red), 'activate'));
  const ajena = { ...pago('TR-301', 150000), observed: true };
  s = await api(red, accion(s, 'payment', ajena));
  await api(red, accion(s, 'payment', pago('TR-SEGUNDA', 1000000)), 409);
  s = await api(red, accion(s, 'reject', { id: ajena.id, note: 'No corresponde al puesto' }));
  assert.equal(cuota(s).payments[0].state, 'rejected');
  assert.equal(cuota(s).review, false);
  assert.equal(cuota(s).paid, 0);
  s = await api(red, accion(s, 'payment', pago('TR-302', 2200000)));
  assert.equal(cuota(s).remaining, 0);
  assert.equal(cuota(s).credit, 1200000);
  fecha('2027-01-01T00:00:00-03:00');
  s = await api(red);
  const enero = cuota(s);
  assert.equal(enero.period, '2027-01');
  assert.equal(enero.carryIn, 1200000);
  assert.equal(enero.charge, 0);
  assert.equal(enero.credit, 200000);
  assert.equal(enero.cap, 500000);
  assert.equal(cuota(await api(responsable)).credit, 200000);
  fecha('2027-02-01T00:00:00-03:00');
  s = await api(red);
  const febrero = cuota(s);
  assert.equal(febrero.carryIn, 200000);
  assert.equal(febrero.remaining, 800000);
  assert.equal(febrero.credit, 0);
  assert.deepEqual(
    puesto(s).orders.map((o) => o.period),
    ['2027-02', '2027-01', '2026-12'],
  );
  assert.deepEqual(puesto(await api(red)), puesto(s));
  assert.equal(puesto(s, 1).orders.length, 0);
});

test('Cobros · reclamar una diferencia permite responder sin modificar la cuota ni divulgar la gestión interna', async (t) => {
  const { api } = await entorno(t);
  let s = await api(red, accion(await api(red), 'activate'));
  const reclamo = accion(s, 'claim', { note: '¿Qué incluye el plan?' });
  await api(red, reclamo, 403);
  await api('p02r', reclamo, 403);
  s = await api(responsable, reclamo);
  assert.equal(cuota(s).review, true);
  assert.equal(cuota(s).reported, false);
  await api(red, accion(s, 'reminder'), 409);
  await api(red, accion(s, 'payment', pago('NO-APLICAR', 1000000)), 409);
  await api(responsable, accion(s, 'resolve', { note: 'auto' }), 403);
  s = await api(red, accion(s, 'follow', { date: s.today, result: 'Revisado', note: 'Nota privada' }));
  s = await api(red, accion(s, 'resolve', { note: 'Incluye 1000 créditos mensuales.' }));
  assert.equal(cuota(s).remaining, 1000000);
  assert.equal(cuota(s).review, false);
  const detalle = await api(responsable);
  assert.match(JSON.stringify(detalle), /1000 créditos mensuales/);
  assert.doesNotMatch(JSON.stringify(detalle), /Nota privada/);
});

test('Cobros · programar el primer día del mes, cancelar el alta y no cobrar la prueba', async (t) => {
  const { api, fecha, corte } = await entorno(t);
  let s = await api(red);
  const mesAnterior = accion(s, 'activate', { period: '2026-11' });
  await api(red, mesAnterior, 409);
  const alta = accion(s, 'planStart', { period: s.period });
  await api(responsable, alta, 403);
  s = await api(red, alta);
  assert.equal(puesto(s).start, '2027-01-01');
  assert.equal(puesto(s).orders.length, 0);
  await api(red, accion(s, 'activate'), 409);
  const plan = { kind: 'plan', i: 0, ed: 1, period: s.period, previous: 'inicial', plan: 'feria' };
  await api(red, plan, 409, 'feria');
  s = await api(red, accion(s, 'cancelStart'));
  assert.equal(puesto(s).start, null);
  const obsoleta = accion(s, 'activate');
  await api(red, plan, 200, 'feria');
  await api(red, obsoleta, 409);
  s = await api(red, accion(await api(red), 'planStart'));
  await operacion(api)(1000000);
  fecha('2027-01-01T02:59:59Z');
  assert.equal(puesto(await api(responsable)).orders.length, 0);
  fecha('2027-01-01T03:00:00Z');
  await corte();
  s = await api(responsable);
  assert.equal(puesto(s).start, null);
  assert.equal(puesto(s).orders.length, 1);
  assert.equal(cuota(s).charge, 2100000);
  assert.equal(cuota(s).first, true);
  assert.equal(cuota(s).issued, 0);
  assert.equal(cuota(s).period, '2027-01');
  assert.equal(puesto(s).suspended, true);
});
