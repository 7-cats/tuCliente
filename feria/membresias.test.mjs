import test from 'node:test';
import assert from 'node:assert/strict';
import { abrirBase } from '../server/db.mjs';
import { accesos, instalar } from './backend.mjs';
import { cambiarPlan, cupos, exigirCupo, mensual, periodo } from './membresias.mjs';

const hoy = new Date('2026-12-20T17:00:00Z');
const enero = new Date('2027-01-01T03:00:00Z');
const tiendas = [{ name: 'A' }, { name: 'B' }];
async function entorno(t) {
  const db = await abrirBase({ memoria: true });
  t.after(() => db.close());
  await instalar(db, accesos(), hoy);
  async function turno({
    estado = 'ok',
    fecha = hoy,
    local = 'p01',
    cliente = 'v1',
    credito = 0,
    used = 0,
    promo = '',
    offerId,
  }) {
    const { rows } = await db.query(
      `INSERT INTO piloto.feria_turnos(ed,cliente_id,local_id,estado,want,creado,vence,periodo,detalle)
       VALUES(1,$1,$2,$3,$4,$5,$6,$7,$8) RETURNING numero`,
      [
        cliente,
        local,
        estado,
        Boolean(promo),
        fecha,
        new Date(+fecha + 300000),
        estado === 'ok' ? periodo(fecha) : null,
        JSON.stringify({ credito, used, promo, offerId, paid: credito * 20 }),
      ],
    );
    return rows[0].numero;
  }
  return { db, turno };
}

test('Renovación · vence solo la base no otorgada y descuentan solo los canjes no reutilizados', async (t) => {
  const { db, turno } = await entorno(t);
  // A otorgó $4.000 de su base de $5.000 y conserva los $2.000 de canjes para la renovación.
  await turno({ credito: 400000 });
  await turno({ used: 200000 });
  // B otorgó $6.000 tras recibir los mismos canjes. Ya reutilizó $1.000.
  await turno({ local: 'p02', used: 200000 });
  await turno({ local: 'p02', credito: 600000 });
  const [a, b] = (await mensual(db, tiendas, hoy)).rows;
  assert.deepEqual([a.quota, a.expired, a.reused, a.discount, a.due], [300000, null, 0, 200000, 800000]);
  assert.deepEqual([b.quota, b.expired, b.reused, b.discount, b.due], [100000, null, 100000, 100000, 900000]);

  const siguiente = await mensual(db, tiendas, enero);
  const [cierreA, cierreB] = siguiente.history[0].rows;
  assert.deepEqual([cierreA.expired, cierreA.discount, cierreA.due], [100000, 200000, 800000]);
  assert.deepEqual([cierreB.expired, cierreB.discount, cierreB.due], [0, 100000, 900000]);
  for (const actual of siguiente.rows) {
    assert.deepEqual([actual.quota, actual.expired, actual.discount, actual.due], [500000, null, 0, 1000000]);
  }
});

test('Saldo a favor · los $2.000 de diciembre se aplican una sola vez y solo al mismo puesto', async (t) => {
  const { db, turno } = await entorno(t);
  await turno({ used: 1200000 });
  const informe = await mensual(db, tiendas, enero);
  const dic = informe.history[0].rows[0];
  assert.equal(informe.history[0].period, '2026-12');
  assert.deepEqual(
    [dic.expired, dic.discount, dic.renewalPrice, dic.carryIn, dic.due, dic.carryOut],
    [500000, 1200000, 1000000, 0, -200000, 200000],
  );
  const [a, b] = informe.rows;
  assert.deepEqual([a.carryIn, a.discount, a.due, a.carryOut, a.quota], [200000, 0, 800000, 0, 500000]);
  assert.deepEqual([b.carryIn, b.due, b.carryOut], [0, 1000000, 0]);
  assert.equal((await cupos(db, enero))('p01'), 500000);
  assert.deepEqual(await mensual(db, tiendas, enero), informe);
  const febrero = await mensual(db, tiendas, new Date('2027-02-01T03:00:00Z'), 'p01');
  assert.equal(febrero.history[0].rows[0].due, 800000);
  const [actual] = febrero.rows;
  assert.deepEqual([actual.carryIn, actual.due, actual.carryOut], [0, 1000000, 0]);
});

test('Saldo a favor · cubre varias cuotas y se combina con nuevos canjes hasta agotarse', async (t) => {
  const { db, turno } = await entorno(t);
  await turno({ used: 2500000 });
  await turno({ fecha: enero, used: 800000 });
  const marzo = new Date('2027-03-01T03:00:00Z');
  const informe = await mensual(db, tiendas, marzo, 'p01');
  const serie = [...informe.history].reverse().concat(informe);
  assert.deepEqual(
    serie.map(({ period, rows: [r] }) => [period, r.carryIn, r.discount, r.due, r.carryOut]),
    [
      ['2026-12', 0, 2500000, -1500000, 1500000],
      ['2027-01', 1500000, 800000, -1300000, 1300000],
      ['2027-02', 1300000, 0, -300000, 300000],
      ['2027-03', 300000, 0, 700000, 0],
    ],
  );
});

test('Saldo a favor · cierra con el cupo anterior y descuenta de la cuota del plan nuevo', async (t) => {
  const { db, turno } = await entorno(t);
  await turno({ used: 2400000 });
  await turno({ credito: 600000 });
  await cambiarPlan(db, enero, 'p01', { period: '2027-01', previous: 'inicial', plan: 'feria' });
  const { history, rows } = await mensual(db, tiendas, enero);
  const dic = history[0].rows[0];
  assert.deepEqual([dic.cap, dic.reused, dic.discount], [500000, 100000, 2300000]);
  assert.deepEqual([dic.renewalPrice, dic.due, dic.carryOut], [2100000, -200000, 200000]);
  const [a] = rows;
  assert.deepEqual(
    [a.quota, a.carryIn, a.renewalPrice, a.due, a.carryOut],
    [1500000, 200000, 2100000, 1900000, 0],
  );
});

test('Rebalance · $5.000 de plan y $2.000 canjeados permiten emitir $7.000 sin duplicar la compensación', async (t) => {
  const { db, turno } = await entorno(t);
  await turno({ credito: 500000 });
  await turno({ used: 200000 });
  await exigirCupo(db, hoy, 'p01', 200000);
  await assert.rejects(exigirCupo(db, hoy, 'p01', 200001), { status: 409 });
  await turno({ credito: 200000 });
  const [a, b] = (await mensual(db, tiendas, hoy)).rows;
  assert.deepEqual(
    [a.cap, a.capacity, a.issued, a.used, a.remaining, a.quota],
    [500000, 700000, 700000, 200000, 0, 0],
  );
  assert.equal(a.due, a.first);
  assert.deepEqual([a.reused, a.discount], [200000, 0]);
  assert.equal(a.promoCount, 0);
  assert.equal(b.quota, 500000);
  const siguiente = await mensual(db, tiendas, enero, 'p01');
  assert.equal(siguiente.rows[0].quota, 500000);
  assert.equal(siguiente.history[0].rows[0].remaining, 0);
  assert.equal(siguiente.history[0].rows[0].capacity, 700000);
});

test('Rebalance · reservas netas por propuesta y cambio de plan respaldado por canjes confirmados', async (t) => {
  const { db, turno } = await entorno(t);
  await cambiarPlan(db, hoy, 'p01', { period: '2026-12', plan: 'feria', previous: 'inicial' });
  await turno({ credito: 600000 });
  const pendiente = await turno({ estado: 'approve', used: 200000 });
  // La reserva del segundo cliente no puede disponer del canje pendiente del primero.
  const mixto = await turno({ estado: 'approve', cliente: 'v2', credito: 150000, used: 50000 });
  const [fila] = (await mensual(db, tiendas, hoy)).rows;
  assert.deepEqual([fila.used, fila.reserved, fila.quota], [0, 100000, 800000]);
  assert.deepEqual([fila.discount, fila.due], [0, 2100000]);
  assert.equal((await cupos(db, new Date(+hoy + 300000)))('p01'), 900000);
  const bajar = { period: '2026-12', plan: 'inicial', previous: 'feria' };
  await assert.rejects(cambiarPlan(db, hoy, 'p01', bajar), { status: 409 });
  await db.query("UPDATE piloto.feria_turnos SET estado='ok',periodo=$1 WHERE numero=$2", [
    periodo(hoy),
    pendiente,
  ]);
  await cambiarPlan(db, hoy, 'p01', bajar);
  assert.equal((await cupos(db, hoy))('p01'), 0);
  await exigirCupo(db, hoy, 'p01', 150000, mixto, 50000);
  await assert.rejects(exigirCupo(db, hoy, 'p01', 150001, mixto, 50000), { status: 409 });
  await exigirCupo(db, hoy, 'p01', 50000, undefined, 50000);
  await assert.rejects(exigirCupo(db, hoy, 'p01', 50001, undefined, 50000), { status: 409 });
  await db.query("UPDATE piloto.feria_turnos SET estado='cancel' WHERE numero=$1", [mixto]);
  assert.equal((await cupos(db, hoy))('p01'), 100000);
});

test('Promociones · se cuentan solo los canjes confirmados del puesto y mes, con el título del comprobante', async (t) => {
  const { db, turno } = await entorno(t);
  const canje = { used: 50000, promo: 'Taza', offerId: 'feria' };
  await turno(canje);
  await turno(canje);
  await turno({ ...canje, offerId: 'segunda' });
  await turno({ ...canje, promo: 'Postal' });
  await turno({ ...canje, estado: 'cancel' });
  await turno({ ...canje, estado: 'approve' });
  await turno({ ...canje, local: 'p02', promo: 'Llavero' });
  await turno({ used: 100000 });
  const { rows, history } = await mensual(db, tiendas, enero, 'p01');
  assert.equal(rows[0].promoCount, 0);
  assert.equal(history[0].rows.length, 1);
  const [anterior] = history[0].rows;
  assert.equal(anterior.promoCount, 4);
  assert.equal(anterior.used, 300000);
  assert.equal(anterior.reserved, 0);
  assert.deepEqual(anterior.promos, [
    { id: 'feria', title: 'Taza', count: 2, used: 100000 },
    { id: 'feria', title: 'Postal', count: 1, used: 50000 },
    { id: 'segunda', title: 'Taza', count: 1, used: 50000 },
  ]);
});
