import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { nuevaClave, preparar, cargarCuentas } from '../accesos.mjs';
import { crearApi } from '../api.mjs';
import { abrirBase } from '../db.mjs';

test('QR de caja con confirmación en la billetera', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'tucliente-qr-'));
  const cuentas = await preparar(dir);
  const db = await abrirBase({ memoria: true });
  t.after(() => db.close());
  await cargarCuentas(db, dir);
  let ahora = new Date('2026-12-12T17:00:00.000Z');
  const api = crearApi(db, { reloj: () => ahora });
  const server = createServer((req,res) => api(req,res,new URL(req.url, 'http://localhost')));
  await new Promise(resolve => server.listen(0,'127.0.0.1',resolve));
  t.after(() => new Promise(resolve => server.close(resolve)));
  const base = 'http://127.0.0.1:' + server.address().port + '/api/';
  const sesiones = new Map();
  async function solicitar(usuario, path, data, esperado = 200) {
    const headers = { 'Content-Type': 'application/json' };
    if (sesiones.has(usuario)) headers.Cookie = sesiones.get(usuario);
    const res = await fetch(base + path, { method: data ? 'POST' : 'GET', headers, body: JSON.stringify(data) });
    const respuesta = await res.json();
    assert.ok([esperado].flat().includes(res.status), path + ' (' + res.status + '): ' + JSON.stringify(respuesta));
    if (path === 'ingresar') sesiones.set(usuario, res.headers.get('set-cookie').split(';')[0]);
    return respuesta;
  }
  for (const c of cuentas) await solicitar(c.id, 'ingresar', { clave: c.clave });
  const a = 'caja-bruma', b = 'caja-ombu', luz = 'socia-luz', leo = 'socio-leo';
  const saldo = async persona => (await solicitar(persona, 'billetera')).saldo;
  const compra = numero => ({ token: nuevaClave(), operacion: 'compra', tipo: 'Ticket', numero, pagado: 1200000, emitido: ahora.toISOString() });
  const descuento = numero => ({ token: nuevaClave(), operacion: 'canje', tipo: 'Ticket', numero, sellos: 1, total: 600000 });

  await t.test('el QR se usa una vez, solo el cliente confirma y la red no recibe el enlace', async () => {
    const solicitud = compra(1);
    const { token } = solicitud;
    await solicitar(luz, 'qr/emitir', solicitud, 403);
    const codigo = await solicitar(a, 'qr/emitir', solicitud);
    assert.equal(codigo.importe, 54000);
    assert.deepEqual(await solicitar(a, 'qr/emitir', solicitud), codigo);
    await solicitar(a, 'qr/emitir', { ...solicitud, pagado: 1100000 }, 409);
    await solicitar(a, 'qr/emitir', compra(1), 409);
    await solicitar(a, 'qr/confirmar', { token }, 403);
    await solicitar(b, 'qr/ver', { token }, 404);
    await solicitar(b, 'qr/cancelar', { token }, 404);
    await solicitar('admin', 'qr/ver', { token }, 403);
    const pendientes = await solicitar('admin', 'admin/pendientes');
    assert.equal(pendientes.codigos[0].id, codigo.id);
    assert.ok(!JSON.stringify(pendientes).includes(token));
    assert.equal((await solicitar(luz, 'qr/ver', { token })).estado, 'pendiente');
    assert.equal(await saldo(luz), 0);
    const confirmar = () => solicitar(luz, 'qr/confirmar', { token, pagado: 9000000, clienteId: leo });
    const dos = await Promise.all([confirmar(), confirmar()]);
    assert.deepEqual(dos[0], dos[1]);
    assert.equal(dos[0].estado, 'confirmado');
    assert.equal(await saldo(luz), 54000);
    assert.equal((await solicitar(a, 'qr'))[0].cliente, 'Luz Díaz');
    await solicitar(leo, 'qr/confirmar', { token }, 409);
    await solicitar(a, 'qr/emitir', compra(1), 409);
    assert.equal((await solicitar(a,'compras',{ ...solicitud, clienteId: luz })).repetida, true);
    assert.equal(await saldo(leo), 0);
  });

  await t.test('en otro local el canje requiere consentimiento y respeta el pago en dinero', async () => {
    const datos = descuento(2);
    const { token } = await solicitar(b, 'qr/emitir', datos);
    assert.equal((await solicitar(luz, 'qr/ver', { token })).importe, 50000);
    assert.equal(await saldo(luz), 54000);
    await solicitar(leo, 'qr/confirmar', { token }, 409);
    assert.equal((await solicitar(b, 'qr/ver', { token })).estado, 'pendiente');
    const intento = () => solicitar(luz, 'qr/confirmar', { token, sellos: 100 });
    const resultados = await Promise.all([intento(), intento()]);
    assert.deepEqual(resultados[0], resultados[1]);
    assert.equal(await saldo(luz), 4000);
    assert.equal((await solicitar(b, 'canjes/caja')).canjes.length, 1);
    await solicitar(b, 'qr/emitir', descuento(2), 409);
    await solicitar(b, 'qr/emitir', { ...compra(2), pagado: 600000 }, 422);
    const suma = await solicitar(b, 'qr/emitir', { ...compra(2), pagado: 550000 });
    await solicitar(leo, 'qr/confirmar', { token: suma.token }, 409);
    await solicitar(luz, 'qr/confirmar', { token: suma.token });
    assert.equal(await saldo(luz), 28750);
    const adicional = await solicitar(a, 'qr/emitir', compra(3));
    await solicitar(luz, 'qr/confirmar', { token: adicional.token });
    const porDni = await solicitar(b, 'canjes', { ...datos, id: nuevaClave(), dni: '32123456' });
    await solicitar(luz, 'canjes/resolver', { id: porDni.id, accion: 'confirmar' }, 409);
  });

  await t.test('la acreditación manual consume la referencia, la cancelación libera el ticket y el QR vence', async () => {
    const datos = compra(4);
    await solicitar(a, 'qr/emitir', datos);
    await solicitar(a, 'compras', { ...datos, clienteId: leo }, 201);
    assert.equal((await solicitar(luz, 'qr/ver', { token: datos.token })).estado, 'usado');
    await solicitar(luz, 'qr/confirmar', { token: datos.token }, 409);
    const cancelar = await solicitar(a, 'qr/emitir', compra(5));
    await solicitar(a, 'qr/cancelar', { token: cancelar.token });
    await solicitar(luz, 'qr/confirmar', { token: cancelar.token }, 409);
    const limite = await solicitar(a, 'qr/emitir', { ...compra(5), emitido: new Date(+ahora - 86400000).toISOString() });
    await solicitar(luz, 'qr/confirmar', { token: limite.token });
    await solicitar(a, 'qr/emitir', { ...compra(6), emitido: new Date(+ahora - 86400001).toISOString() }, 422);
    const vencido = await solicitar(b, 'qr/emitir', descuento(6));
    ahora = new Date(+ahora + 300000);
    await solicitar(leo, 'qr/confirmar', { token: vencido.token }, 410);
    assert.equal((await solicitar(b, 'qr/ver', { token: vencido.token })).estado, 'vencido');
  });

  await t.test('dos locales compiten por el último sello y sólo el ganador lo descuenta', async () => {
    assert.equal(await saldo(leo), 54000);
    const primero = await solicitar(a, 'qr/emitir', descuento(9));
    const segundo = await solicitar(b, 'qr/emitir', descuento(9));
    const resultados = await Promise.all([primero, segundo].map(q =>
      solicitar(leo, 'qr/confirmar', { token: q.token }, [200,409])));
    assert.equal(resultados.filter(q => q.estado === 'confirmado').length, 1);
    assert.match(resultados.find(q => q.error).error, /alcanzan/);
    assert.equal(await saldo(leo), 4000);
  });

  await t.test('el cliente aprueba una promoción por su precio publicado', async () => {
    const inicial = await saldo(luz);
    const promo = await solicitar(b, 'promociones', { id: nuevaClave(), titulo: 'Agenda', sellos: 1, detalle: 'Tapa dura', activa: true, revision: 0 });
    const datos = { ...descuento(10), promoId: promo.id, revision: promo.revision };
    await solicitar(b, 'qr/emitir', { ...datos, sellos: 2 }, 409);
    const codigo = await solicitar(b, 'qr/emitir', datos);
    assert.equal(codigo.total, null);
    assert.equal(codigo.detalle, promo.detalle);
    const canje = await solicitar(luz, 'qr/confirmar', { token: datos.token });
    assert.equal(canje.titulo, promo.titulo);
    assert.equal(await saldo(luz), inicial - 50000);
  });

  await t.test('rechazo, cambios en la promoción y desactivación del local dejan el saldo intacto', async () => {
    const inicial = await saldo(luz);
    const promo = await solicitar(a, 'promociones', { id: nuevaClave(), titulo: 'Un café', sellos: 1, detalle: 'Cortado', activa: true, revision: 0 });
    const beneficio = () => ({ ...descuento(7), promoId: promo.id, revision: promo.revision });
    const rechazado = await solicitar(a, 'qr/emitir', beneficio());
    assert.equal((await solicitar(luz, 'qr/rechazar', { token: rechazado.token })).estado, 'rechazado');
    const impedido = await solicitar(a, 'qr/emitir', beneficio());
    await solicitar(a, 'promociones', { ...promo, activa: false });
    await solicitar(luz, 'qr/confirmar', { token: impedido.token }, 409);
    const pendiente = await solicitar(a, 'qr/emitir', compra(8));
    await db.query('UPDATE piloto.locales SET activo=false WHERE id=$1', ['bruma']);
    await solicitar(luz, 'qr/confirmar', { token: pendiente.token }, 409);
    assert.equal(await saldo(luz), inicial);
  });
});
