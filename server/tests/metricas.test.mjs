import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { abrirBase } from '../db.mjs';
import { obtenerMetricas } from '../metricas.mjs';
import { calcularCredito } from '../../shared/credito.mjs';

const admin = { admin: true };
const responsable = { local_id: 'b', gestiona_promociones: true };
const ahora = new Date('2026-12-15T02:59:00.000Z');

test('las métricas solo permiten consultar el ámbito propio', async () => {
  for (const actor of [{}, { local_id: 'b' }, { gestiona_promociones: true }]) {
    await assert.rejects(obtenerMetricas(null, actor, {}, ahora), { status: 403 });
  }
  await assert.rejects(obtenerMetricas(null, responsable, { local: 'a' }, ahora), { status: 403 });
  await assert.rejects(obtenerMetricas(null, admin, { dias: '1000' }, ahora), { status: 400 });
});

test('las métricas separan importes, visitas y primeras compras con canje desde otro local', async t => {
  const db = await abrirBase({ memoria: true });
  t.after(() => db.close());
  await db.query("INSERT INTO piloto.locales(id,nombre,punto) VALUES ('a','Local A',1), ('b','Local B',1)");
  await db.query(`INSERT INTO piloto.cuentas(id,nombre,clave_hash,local_id,dni) VALUES
    ('a','Caja A','a','a',NULL), ('b','Caja B','b','b',NULL),
    ('uno','Persona uno','c',NULL,'11222333'), ('dos','Persona dos','d',NULL,'33444555')`);
  async function compra(local, cliente, numero, fecha, pagado) {
    const { aporte, comision, credito } = calcularCredito(pagado);
    await db.query(`INSERT INTO piloto.compras
      (id,local_id,cajero_id,cliente_id,tipo,punto,numero,emitido,acreditado,periodo,pagado,aporte,comision,credito)
      VALUES($1,$2,$2,$3,'Ticket',1,$4,$5,$5,'2026-12-01',$6,$7,$8,$9)`,
      [randomUUID(), local, cliente, numero, fecha, pagado, aporte, comision, credito]);
  }
  const consultar = (actor, local) => obtenerMetricas(db, actor, { dias: '7', local }, ahora);
  await assert.rejects(consultar(admin, 'inexistente'), { status: 404 });
  const sinDatos = await consultar(responsable);
  assert.equal(sinDatos.actual.clientes, 0);
  assert.equal(sinDatos.qr.segundos, null);
  assert.equal(sinDatos.serie.length, 7);
  assert.equal(sinDatos.actual.desde, '2026-12-08');
  assert.equal(sinDatos.actual.hasta, '2026-12-14');

  await compra('a', 'uno', 1, '2026-12-08T02:59:59Z', 2_400_000);
  await compra('a', 'dos', 2, '2026-12-08T03:00:00Z', 1_200_000);
  await compra('b', 'uno', 13, '2026-12-10T03:05:00Z', 550_000);
  await compra('b', 'dos', 15, '2026-12-11T14:00:00Z', 800_000);
  await compra('b', 'dos', 16, '2026-12-15T02:58:00Z', 400_000);
  await db.query(`INSERT INTO piloto.canjes
    (id,origen,cliente_id,local_id,iniciador,cajero_id,tipo,punto,numero,titulo,detalle,promo_id,
     sellos,importe,creado,vence,resuelto,estado)
    VALUES
    ('x','caja','uno','b','b','b','Ticket',1,13,'Descuento','',NULL,1,50000,
       '2026-12-10T02:55Z','2026-12-10T03:00Z','2026-12-10T02:59Z','confirmado'),
    ('y','caja','dos','b','b','b','Ticket',1,17,'Café','', 'promo',1,50000,
       '2026-12-11T15:00Z','2026-12-11T15:05Z','2026-12-11T15:01Z','confirmado'),
    ('z','caja','dos','b','b','b','Ticket',1,18,'Otro','',NULL,1,50000,
       '2026-12-14T15:00Z','2026-12-14T15:05Z','2026-12-14T15:01Z','rechazado')`);
  await db.query(`INSERT INTO piloto.devoluciones(canje_id,cajero_id,devuelto)
    VALUES ('y','b','2026-12-12T14:00Z')`);
  await db.query(`INSERT INTO piloto.reclamos
    (id,local_id,cliente_id,tipo,punto,numero,emitido,creado,total,pagado,estado,resuelto)
    VALUES ($1,'b','uno','Factura B',1,90,'2026-12-11T14:00Z','2026-12-11T14:01Z',200,200,'rechazado','2026-12-11T14:02Z'),
           ($2,'a','dos','Factura B',1,91,'2026-12-11T10:00Z','2026-12-11T14:00Z',200,200,'pendiente',NULL)`,
    [randomUUID(), randomUUID()]);
  const local = await consultar(responsable);
  assert.deepEqual(local.actual, {
    desde: '2026-12-08', hasta: '2026-12-14', ventas: 1_750_000, compras: 3,
    aportes: 87_500, creditos: 78_750, comision: 8750, canjes: 2, canjeado: 100_000, sellos: 2,
    devoluciones: 1, devuelto: 50_000, clientes: 2, recurrentes: 1, primeras: 1,
  });
  assert.equal(local.serie[1].canjes, 1);
  assert.equal(local.serie[2].ventas, 550_000);
  assert.equal(local.serie[6].ventas, 400_000);
  assert.equal(local.beneficios.find(item => item.promocion).titulo, 'Café');
  assert.deepEqual(local.qr, { caja: 0, facturas: 1, acreditadas: 0, pendientes: 0, rechazadas: 1, segundos: 60 });
  assert.doesNotMatch(JSON.stringify(local), /Local A|11222333|Persona uno/);
  assert.deepEqual((await consultar(admin, 'b')).actual, local.actual);
  const red = await consultar(admin);
  assert.equal(red.actual.clientes, 2);
  assert.equal(red.qr.pendientes, 1);
  assert.equal(red.actual.ventas, 2_950_000);
  assert.equal(red.anterior.ventas, 2_400_000);
  assert.equal(red.porLocal.length, 2);
  assert.equal(red.porLocal[0].id, 'b');
});
