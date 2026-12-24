import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import test from 'node:test';
import { digest, nuevaClave } from '../accesos.mjs';
import { crearApi } from '../api.mjs';
import { abrirBase } from '../db.mjs';

const cuit = 30000000007;
function factura(numero, cambios = {}) {
  const datos = {
    ver: 1, fecha: '2026-12-31', cuit, ptoVta: 1, tipoCmp: 6, nroCmp: numero,
    importe: 12000, moneda: 'PES', ctz: 1, tipoCodAut: 'E', codAut: 12345678901234, ...cambios,
  };
  return 'https://www.arca.gob.ar/fe/qr/?p=' + encodeURIComponent(Buffer.from(JSON.stringify(datos)).toString('base64'));
}

test('factura electrónica presentada desde la billetera y verificada en caja', async t => {
  const db = await abrirBase({ memoria: true });
  t.after(() => db.close());
  await db.query(`INSERT INTO piloto.locales(id,nombre,punto,cuit)
    VALUES ('a','Local A',1,$1), ('b','Local B',1,NULL)`, [String(cuit)]);
  let ahora = new Date('2027-01-01T02:59:00Z'); // 31 de diciembre, 23:59 en Argentina.
  const api = crearApi(db, { reloj: () => ahora });
  const server = createServer((req,res) => api(req,res,new URL(req.url,'http://localhost')));
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise(resolve => server.close(resolve)));
  const base = 'http://127.0.0.1:' + server.address().port + '/api/';
  const sesiones = new Map();
  async function pedir(usuario, ruta, datos, esperado = 200) {
    const headers = { 'Content-Type': 'application/json' };
    if (sesiones.has(usuario)) headers.Cookie = sesiones.get(usuario);
    const res = await fetch(base + ruta, { method: datos ? 'POST' : 'GET', headers, body: JSON.stringify(datos) });
    const body = await res.json();
    assert.equal(res.status, esperado, ruta + ' ' + JSON.stringify(body));
    if (ruta === 'ingresar') sesiones.set(usuario, res.headers.get('set-cookie').split(';')[0]);
    return body;
  }
  for (const [id, local, dni] of [
    ['caja', 'a', null], ['otra', 'b', null], ['admin', null, null],
    ['luz', null, '32123456'], ['leo', null, '32123457'],
  ]) {
    const clave = nuevaClave();
    await db.query(`INSERT INTO piloto.cuentas(id,nombre,clave_hash,local_id,dni,admin)
      VALUES($1,$1,$2,$3,$4,$5)`, [id, digest(clave), local, dni, id === 'admin']);
    await pedir(id, 'ingresar', { clave });
  }

  await t.test('lee importes y referencias compatibles sin acreditar ni guardar reclamos', async () => {
    for (const [tipoCmp, letra] of [[1,'A'],[6,'B'],[11,'C']]) {
      const enlace = factura(15, { tipoCmp });
      assert.deepEqual(await pedir('luz', 'reclamos/leer', { enlace }), {
        local: 'Local A', ticket: 'Factura ' + letra + ' 00001-00000015', fecha: '2026-12-31',
        pagado: 1_200_000, total: 1_200_000, credito: 54_000,
      });
    }
    for (const enlace of ['https://ejemplo.test/', factura(15,{ moneda: 'USD' }), factura(15,{ tipoCodAut: 'X' })]) {
      await pedir('luz', 'reclamos/leer', { enlace }, 400);
    }
    await pedir('luz', 'reclamos/leer', { enlace: factura(15,{ ptoVta: 2 }) }, 404);
    await pedir('caja', 'reclamos/leer', { enlace: factura(15) }, 403);
    await pedir('admin', 'reclamos/leer', { enlace: factura(15) }, 403);
    assert.deepEqual(await pedir('admin', 'reclamos'), []);
    assert.equal((await pedir('luz', 'billetera')).saldo, 0);
  });

  await t.test('la misma factura cargada en caja y reclamada por dos personas acredita una sola vez', async () => {
    const solicitud = { enlace: factura(20), hora: '23:00', pagado: 1_200_000 };
    const solicitar = () => pedir('luz', 'reclamos', solicitud);
    const [primera, repetida] = await Promise.all([solicitar(), solicitar()]);
    assert.equal(primera.id, repetida.id);
    await pedir('luz', 'reclamos', { ...solicitud, hora: '22:30' }, 409);
    assert.deepEqual(await pedir('leo', 'reclamos'), []);
    assert.deepEqual(await pedir('otra', 'reclamos'), []);
    assert.equal((await pedir('admin', 'reclamos'))[0].estado, 'pendiente');
    const resolver = { id: primera.id, accion: 'aprobar', pagado: solicitud.pagado };
    await pedir('otra', 'reclamos/resolver', resolver, 404);
    await pedir('luz', 'reclamos/resolver', resolver, 403);
    await pedir('admin', 'reclamos/resolver', resolver, 403);
    const ajena = await pedir('leo', 'reclamos', solicitud);
    const venta = { tipo: 'Factura B', numero: 20, clienteId: 'luz', pagado: 1_200_000, emitido: '2027-01-01T02:00:00Z' };
    await pedir('caja', 'compras', venta, 201);
    assert.equal((await pedir('luz', 'reclamos'))[0].estado, 'acreditado');
    assert.equal((await pedir('leo', 'reclamos'))[0].estado, 'rechazado');
    await pedir('caja', 'reclamos/resolver', { ...resolver, id: ajena.id }, 409);
    await pedir('caja', 'reclamos/resolver', resolver);
    await pedir('luz', 'reclamos/leer', solicitud, 409);
    await pedir('leo', 'reclamos', solicitud, 409);
    assert.equal((await pedir('luz', 'billetera')).saldo, 54_000);
    assert.equal((await pedir('leo', 'billetera')).saldo, 0);
  });

  await t.test('al completar por DNI, el reclamo muestra el pago efectivo verificado por la caja', async () => {
    const { id } = await pedir('leo', 'reclamos', { enlace: factura(25), hora: '23:00', pagado: 1_200_000 });
    const venta = { tipo: 'Factura B', numero: 25, clienteId: 'leo', pagado: 1_000_000, emitido: '2027-01-01T02:00:00Z' };
    await pedir('caja', 'compras', venta, 201);
    const reclamo = (await pedir('leo', 'reclamos')).find(r => r.id === id);
    assert.equal(reclamo.estado, 'acreditado');
    assert.equal(reclamo.pagado, venta.pagado);
  });

  await t.test('descuenta el canje de esa billetera y permite reclamar de nuevo tras un rechazo', async () => {
    const canje = await pedir('caja', 'canjes', { id: nuevaClave(), tipo: 'Factura B', numero: 30,
      dni: '32123456', sellos: 1, total: 600_000 });
    await pedir('luz', 'canjes/resolver', { id: canje.id, accion: 'confirmar' });
    const enlace = factura(30, { importe: 6000 });
    const vista = await pedir('luz', 'reclamos/leer', { enlace });
    assert.equal(vista.pagado, 550_000);
    assert.equal(vista.credito, 24_750);
    const neta = await pedir('luz', 'reclamos/leer', { enlace: factura(30, { importe: 5500 }) });
    assert.equal(neta.credito, 24_750);
    await pedir('luz', 'reclamos/leer', { enlace: factura(30, { importe: 5800 }) },409);
    await pedir('leo', 'reclamos/leer', { enlace }, 409);
    const solicitud = { enlace, hora: '23:59', pagado: vista.pagado };
    await pedir('luz', 'reclamos', { ...solicitud, pagado: vista.total }, 409);
    const primero = await pedir('luz', 'reclamos', solicitud);
    await pedir('caja', 'reclamos/resolver', { id: primero.id, accion: 'rechazar', motivo: 'Revisá el horario' });
    const { id } = await pedir('luz', 'reclamos', solicitud);
    assert.notEqual(id, primero.id);
    await pedir('caja', 'reclamos/resolver', { id, accion: 'aprobar', pagado: vista.total }, 400);
    await pedir('caja', 'reclamos/resolver', { id, accion: 'aprobar', pagado: vista.pagado });
    assert.equal((await pedir('luz', 'billetera')).saldo, 28_750);
    const repetida = await pedir('caja', 'compras', { tipo: 'Factura B', numero: 30, clienteId: 'luz',
      pagado: vista.pagado, emitido: ahora.toISOString() });
    assert.equal(repetida.repetida, true);
  });

  await t.test('presentar a las 24 h conserva el derecho y la acreditación se imputa al mes siguiente', async () => {
    const solicitud = { enlace: factura(40, { fecha: '2026-12-30' }), pagado: 1_200_000, hora: '23:59' };
    const saldoInicial = (await pedir('leo', 'billetera')).saldo;
    await pedir('leo', 'reclamos', { ...solicitud, hora: '23:58' }, 422);
    const { id } = await pedir('leo', 'reclamos', solicitud);
    ahora = new Date('2027-01-01T03:05:00Z');
    assert.equal((await pedir('leo', 'reclamos', solicitud)).id, id);
    const aprobar = () => pedir('caja', 'reclamos/resolver', { id, accion: 'aprobar', pagado: 1_100_000 });
    await Promise.all([aprobar(), aprobar()]);
    const resultado = await db.query("SELECT periodo::text, comision, aporte, credito FROM piloto.compras WHERE numero=40");
    assert.equal(resultado.rows.length, 1);
    const compra = resultado.rows[0];
    assert.equal(compra.periodo, '2027-01-01');
    assert.equal(Number(compra.aporte), 55_000);
    assert.equal(Number(compra.comision), 5_500);
    assert.equal(Number(compra.credito), 49_500);
    assert.equal((await pedir('leo', 'billetera')).saldo, saldoInicial + 49_500);
    const reclamo = (await pedir('leo', 'reclamos')).find(r => r.id === id);
    assert.equal(reclamo.estado, 'acreditado');
    assert.equal(reclamo.pagado, 1_100_000);
  });
});
