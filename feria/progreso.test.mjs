import assert from 'node:assert/strict';
import test from 'node:test';
import { S } from './modelo.mjs';
import { catalogoVisitante, progreso } from './progreso.mjs';

test('incluye el crédito parcial y habilita el canje recién al completar la meta', () => {
  assert.deepEqual(progreso(2, S * 1.5), {
    falta: 25000,
    porcentaje: 75,
    mensaje: 'Te faltan $250 de crédito',
  });
  const ultimoCentavo = progreso(2, 2 * S - 1);
  assert.equal(ultimoCentavo.falta, 1);
  assert.ok(ultimoCentavo.porcentaje < 100);
  assert.equal(ultimoCentavo.mensaje, 'Te faltan $0,01 de crédito');
  assert.equal(progreso(1, S - 100).mensaje, 'Te falta $1 de crédito');
  for (const credit of [2 * S, 3 * S]) {
    assert.deepEqual(progreso(2, credit), { falta: 0, porcentaje: 100, mensaje: '' });
  }
});

test('prioriza canjeables y luego cercanos, respetando puesto, revisión y visibilidad', () => {
  const oferta = (cost, offer = true) => ({ id: 'b' + cost, cost, offer, revision: 3 });
  const shops = [
    { active: true, offers: [oferta(6), oferta(2), oferta(1, false)] },
    { active: false, offers: [oferta(1)] },
    { active: true, offers: [oferta(3), oferta(1), oferta(6)] },
  ];
  const lista = catalogoVisitante(shops, 2.5 * S);
  assert.deepEqual(
    lista.map(({ i, b, falta }) => [i, b.cost, falta]),
    [
      [0, 2, 0],
      [2, 1, 0],
      [2, 3, 0.5 * S],
      [0, 6, 3.5 * S],
      [2, 6, 3.5 * S],
    ],
  );
  assert.equal(lista[0].b, shops[0].offers[1]);
  assert.equal(lista[2].shop, shops[2]);
  assert.equal(shops[0].offers[0].cost, 6);
});

test('sin saldo empieza por la meta más accesible y admite puestos del ensayo anterior', () => {
  const shops = [4, 1].map((cost) => ({ active: true, cost, offer: true }));
  const [primero] = catalogoVisitante(shops, 0);
  assert.equal(primero.i, 1);
  assert.equal(primero.b.id, 'feria');
  assert.equal(primero.falta, S);
  assert.equal(primero.porcentaje, 0);
  assert.deepEqual(catalogoVisitante([{ active: true, offers: [] }], S), []);
});
