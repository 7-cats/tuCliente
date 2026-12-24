import assert from 'node:assert/strict';
import { mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { cargarCuentas, crearAdministrador, nuevaClave, preparar } from '../accesos.mjs';
import { crearApi } from '../api.mjs';
import { abrirBase } from '../db.mjs';

test('administración de la red en un piloto con cuentas anteriores', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'tc-admin-'));
  const cuentas = await preparar(dir);
  await assert.rejects(crearAdministrador(dir), /administración/);
  // El manifiesto original del piloto solo contenía cajas y clientes.
  const archivo = join(dir, 'cuentas.json');
  const config = JSON.parse(await readFile(archivo, 'utf8'));
  config.cuentas = config.cuentas.filter(c => !c.admin);
  await writeFile(archivo, JSON.stringify(config));
  const db = await abrirBase({ memoria: true });
  t.after(() => db.close());
  await cargarCuentas(db, dir);

  const ahora = new Date('2026-12-12T15:00:00.000Z');
  const api = crearApi(db, { reloj: () => ahora });
  const server = createServer((req, res) => api(req, res, new URL(req.url, 'http://localhost')));
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise(resolve => server.close(resolve)));
  const base = 'http://127.0.0.1:' + server.address().port + '/api/';
  async function pedir(sesion, ruta, datos, esperado = 200) {
    const headers = { 'Content-Type': 'application/json' };
    if (sesion) headers.Cookie = sesion;
    const res = await fetch(base + ruta, { method: datos ? 'POST' : 'GET', headers, body: JSON.stringify(datos) });
    const cuerpo = await res.json();
    assert.equal(res.status, esperado, ruta + ' · ' + (cuerpo.error || res.status));
    if (ruta === 'ingresar' && res.ok) return res.headers.get('set-cookie').split(';')[0];
    return cuerpo;
  }
  const ingresar = (clave, esperado) => pedir(null, 'ingresar', { clave }, esperado);
  const clave = id => cuentas.find(c => c.id === id).clave;
  const bruma = await ingresar(clave('caja-bruma'));
  const cliente = await ingresar(clave('socia-luz'));
  const billetera = () => pedir(cliente, 'billetera');
  const compra = { tipo: 'Ticket', numero: 75, emitido: ahora.toISOString(), pagado: 1200000 };
  await pedir(bruma, 'compras', { ...compra, clienteId: 'socia-luz' }, 201);
  await ingresar(clave('admin'), 401);

  const claveAdmin = await crearAdministrador(dir);
  await assert.rejects(crearAdministrador(dir), { code: 'EEXIST' });
  await cargarCuentas(db, dir);
  const admin = await ingresar(claveAdmin);
  const panel = () => pedir(admin, 'admin');
  const id = nuevaClave();
  const ficha = { id, nombre: 'Heladería Plaza', punto: 3, rubro: 'Heladería', direccion: 'Sucre 200',
    horarios: 'Viernes a domingo', latitud: -34.6, longitud: -58.41, cuit: '30-12345678-1', revision: 0 };
  const actual = async () => (await panel()).locales.find(l => l.id === id);
  const caja = { id, cajaId: nuevaClave(), clave: nuevaClave(), responsable: false, nombre: 'Caja de tarde' };
  const responsable = { id, cajaId: nuevaClave(), clave: nuevaClave(), responsable: true, nombre: 'Encargada' };
  const promo = { id: nuevaClave(), titulo: 'Cuarto de helado', detalle: 'Para llevar', sellos: 2, activa: true, revision: 0 };
  const urlPromo = 'promociones?local=' + id;

  await t.test('el acceso nuevo conserva sesiones y saldo, y respeta los permisos por rol', async () => {
    assert.equal((await pedir(admin, 'sesion')).rol, 'admin');
    assert.equal((await pedir(bruma, 'sesion')).rol, 'caja');
    assert.equal((await billetera()).saldo, 54000);
    assert.equal((await panel()).locales.length, 2);
    await pedir(null, 'admin', undefined, 401);
    for (const sesion of [cliente, bruma]) {
      await pedir(sesion, 'admin', undefined, 403);
      await pedir(sesion, 'admin/pendientes', undefined, 403);
      await pedir(sesion, 'admin/local', { ...ficha, admin: true }, 403);
      await pedir(sesion, 'admin/caja', caja, 403);
      await pedir(sesion, 'admin/estado', { id: 'bruma', activo: false, revision: 1 }, 403);
      await pedir(sesion, 'admin/acceso', { id: 'bruma', cajaId: 'caja-bruma', habilitada: false }, 403);
    }
    for (const ruta of ['billetera', 'caja', 'canjes/caja', 'qr']) await pedir(admin, ruta, undefined, 403);
    for (const ruta of ['socio', 'compras', 'canjes', 'canjes/resolver', 'reclamos/resolver', 'liquidaciones/devoluciones']) {
      await pedir(admin, ruta, {}, 403);
    }
  });

  await t.test('el alta conserva el punto y protege la ficha contra reintentos y ediciones simultáneas', async () => {
    await pedir(admin, 'admin/local', { ...ficha, longitud: null }, 400);
    await pedir(admin, 'admin/local', { ...ficha, cuit: '1234' }, 400);
    const local = await pedir(admin, 'admin/local', ficha);
    assert.equal(local.cuit, '30123456781');
    assert.deepEqual(await pedir(admin, 'admin/local', ficha), local);
    await pedir(admin, 'admin/local', { ...ficha, nombre: 'Otra ficha' }, 409);
    await pedir(admin, 'admin/local', { ...ficha, id: nuevaClave(), cuit: local.cuit }, 409);
    await pedir(admin, 'admin/local', { ...local, punto: 6 }, 409);
    await pedir(admin, 'admin/local', { ...local, direccion: 'Sucre 345' });
    await pedir(admin, 'admin/local', { ...local, direccion: 'Sucre 100' }, 409);
    assert.equal((await actual()).revision, 2);
    const publico = (await billetera()).locales.find(l => l.id === id);
    assert.equal(publico.direccion, 'Sucre 345');
    assert.equal(publico.latitud, ficha.latitud);
    assert.ok(!('cuit' in publico));
    assert.equal((await panel()).actividad.length, 2);
  });

  await t.test('duplicar un alta no repite accesos ni deja datos de acceso en el panel', async () => {
    const altas = await Promise.all([pedir(admin,'admin/caja',caja), pedir(admin,'admin/caja',caja)]);
    assert.deepEqual(altas, [{ id: caja.cajaId }, { id: caja.cajaId }]);
    await pedir(admin, 'admin/caja', { ...caja, responsable: true }, 409);
    await pedir(admin, 'admin/caja', { ...caja, cajaId: nuevaClave() }, 409);
    await pedir(admin, 'admin/caja', responsable);
    const datos = await panel();
    assert.equal(datos.cajas.filter(c => c.localId === id).length, 2);
    assert.equal(datos.actividad.length, 4);
    for (const secreto of [claveAdmin, caja.clave, responsable.clave, 'clave_hash']) {
      assert.ok(!JSON.stringify(datos).includes(secreto));
    }
  });

  const cajero = await ingresar(caja.clave);
  const dueña = await ingresar(responsable.clave);
  await t.test('la promoción de administración queda solo en su local y se publica una vez', async () => {
    for (const ruta of ['metricas','liquidaciones','promociones','admin']) await pedir(cajero, ruta, undefined, 403);
    await pedir(cajero, urlPromo, promo, 403);
    await pedir(dueña, 'metricas?local=bruma', undefined, 403);
    await pedir(dueña, 'admin', undefined, 403);
    await pedir(dueña, 'liquidaciones/cerrar', { periodo: '2026-11' }, 403);
    await pedir(admin, 'promociones', promo, 404);
    const creada = await pedir(admin, urlPromo, promo);
    assert.deepEqual(await pedir(admin, urlPromo, promo), creada);
    assert.deepEqual(await pedir(dueña, 'promociones'), [creada]);
    assert.deepEqual(await pedir(bruma, urlPromo), []);
    await pedir(bruma, urlPromo, { ...creada, activa: false }, 404);
    const ofertas = (await billetera()).promociones;
    assert.deepEqual(ofertas.map(p => [p.titulo,p.localId]), [[promo.titulo,id]]);
    assert.equal((await panel()).actividad.filter(a => a.accion.includes(promo.titulo)).length, 1);
  });

  const emitir = (sesion, numero) => pedir(sesion, 'qr/emitir', { ...compra, numero, operacion: 'compra', token: nuevaClave() });
  const solicitud = (sesion, numero) => pedir(sesion, 'canjes', { id: nuevaClave(), tipo: 'Ticket', numero,
    total: 600000, sellos: 1, dni: '32123456' });
  async function verificarCancelacion(qr, canje) {
    assert.equal((await pedir(cliente, 'qr/ver', { token: qr.token })).estado, 'cancelado');
    await pedir(cliente, 'qr/confirmar', { token: qr.token }, 409);
    assert.equal((await billetera()).canjes.find(c => c.id === canje.id).estado, 'cancelado');
    await pedir(cliente, 'canjes/resolver', { id: canje.id, accion: 'confirmar' }, 409);
    assert.equal((await billetera()).saldo, 54000);
  }

  await t.test('revocar una sola caja cancela sus QR y solicitudes, y cierra todas sus sesiones', async () => {
    const otraSesion = await ingresar(caja.clave);
    const qr = await emitir(cajero, 10);
    const canje = await solicitud(cajero, 11);
    const acceso = { id, cajaId: caja.cajaId, habilitada: false };
    await pedir(admin, 'admin/acceso', { ...acceso, id: 'bruma' }, 404);
    await pedir(admin, 'admin/acceso', acceso);
    await pedir(admin, 'admin/acceso', acceso);
    await ingresar(caja.clave, 401);
    await pedir(cajero, 'caja', undefined, 401);
    await pedir(dueña, 'caja');
    await pedir(admin, 'admin/acceso', { ...acceso, habilitada: true });
    await pedir(otraSesion, 'sesion', undefined, 401);
    await verificarCancelacion(qr, canje);
  });

  await t.test('al pausar y reactivar el local se conservan su ficha y sus promociones sin reabrir sesiones ni QR', async () => {
    const nuevaSesion = await ingresar(caja.clave);
    const qr = await emitir(dueña, 12);
    const canje = await solicitud(nuevaSesion, 13);
    const pausa = { id, activo: false, revision: (await actual()).revision };
    await pedir(admin, 'admin/estado', { ...pausa, revision: 1 }, 409);
    await pedir(admin, 'admin/estado', pausa);
    await ingresar(caja.clave, 401);
    await pedir(dueña, 'sesion', undefined, 401);
    await pedir(bruma, 'caja');
    const vista = await billetera();
    assert.ok(!vista.locales.some(l => l.id === id));
    assert.ok(!vista.promociones.some(p => p.localId === id));
    await cargarCuentas(db, dir);
    assert.equal((await actual()).activo, false);
    await pedir(admin, 'admin/estado', { id, activo: true, revision: (await actual()).revision });
    await pedir(nuevaSesion, 'sesion', undefined, 401);
    await verificarCancelacion(qr, canje);
    assert.equal((await pedir(await ingresar(caja.clave), 'sesion')).local, ficha.nombre);
    const reactivada = await billetera();
    assert.ok(reactivada.locales.some(l => l.id === id));
    assert.ok(reactivada.promociones.some(p => p.localId === id));
  });
});
