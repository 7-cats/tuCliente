import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { abrirBase } from '../db.mjs';
import { preparar, cargarCuentas, nuevaClave } from '../accesos.mjs';
import { crearApi } from '../api.mjs';
import { calcularCredito, leerPesos } from '../../shared/credito.mjs';

test('la caja interpreta pesos argentinos y distribuye centavos con mitades hacia arriba', () => {
  assert.equal(leerPesos('12.000'), 1200000);
  assert.equal(leerPesos('12.000,50'), 1200050);
  assert.equal(leerPesos('12.40'), null);
  assert.equal(leerPesos('-1'), null);
  assert.deepEqual(calcularCredito(1200000), { aporte: 60000, comision: 6000, credito: 54000 });
  assert.deepEqual(calcularCredito(90), { aporte: 5, comision: 1, credito: 4 });
});

test('caja y billetera comparten una sola acreditación por compra', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'tc-acreditacion-'));
  const cuentas = await preparar(dir);
  const db = await abrirBase({ memoria: true });
  t.after(() => db.close());
  await cargarCuentas(db, dir);
  let ahora = new Date('2026-12-01T03:05:00Z');
  const api = crearApi(db, { reloj: () => ahora });
  const server = createServer((req, res) => api(req, res, new URL(req.url, 'http://localhost')));
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise(resolve => server.close(resolve)));
  const base = 'http://127.0.0.1:' + server.address().port + '/api/';
  async function call(path, cookie, data) {
    const headers = { 'Content-Type': 'application/json' };
    if (cookie) headers.Cookie = cookie;
    const res = await fetch(base + path, { method: data === undefined ? 'GET' : 'POST', headers, body: JSON.stringify(data) });
    return { status: res.status, body: await res.json(), cookie: res.headers.get('set-cookie')?.split(';')[0] };
  }
  async function login(id) {
    const result = await call('ingresar', null, { clave: cuentas.find(c => c.id === id).clave });
    assert.equal(result.status, 200); return result.cookie;
  }
  const caja = await login('caja-bruma'), otra = await login('caja-ombu');
  const luz = await login('socia-luz'), leo = await login('socio-leo');
  const cliente = (await call('socio', caja, { dni: '32.123.456' })).body;
  assert.deepEqual(cliente, { nombre: 'Luz Díaz', clienteId: 'socia-luz', terminacionDni: '3456' });
  for (const datos of [{ dni: '32123456' }, { nombre: 'LUZ DIAZ' }, { nombre: ' luz  díaz ' }, { nombre: 'Luz Díaz' }]) {
    assert.deepEqual((await call('socio', caja, datos)).body, cliente);
  }
  assert.equal((await call('socio', caja, { dni: 'TC-1001' })).status, 400);
  assert.equal((await call('socio', caja, { dni: '32123458' })).status, 404);
  assert.equal((await call('socio', luz, { dni: '32123456' })).status, 403);
  const compra = { clienteId: cliente.clienteId, tipo: 'Ticket', numero: 19, pagado: 1200000, emitido: '2026-12-01T02:00:00.000Z' };
  assert.equal((await call('billetera')).status, 401);
  assert.equal((await call('ingresar', null, { clave: '32123456' })).status, 401);
  assert.equal((await call('caja', luz)).status, 403);
  assert.equal((await call('compras', luz, compra)).status, 403);
  assert.equal((await call('billetera', caja)).status, 403);
  assert.equal((await call('billetera', luz)).body.saldo, 0);
  const [uno, dos] = await Promise.all([call('compras', caja, compra), call('compras', caja, compra)]);
  assert.deepEqual([uno.status, dos.status].sort(), [200, 201]);
  assert.equal(uno.body.movimiento.id, dos.body.movimiento.id);
  const wallet = (await call('billetera', luz)).body;
  assert.equal(wallet.saldo, 54000);
  assert.equal(wallet.valorSello, 50000);
  assert.equal(wallet.movimientos.length, 1);
  assert.equal(wallet.movimientos[0].local, 'Café Bruma');
  assert.equal((await call('billetera', leo)).body.saldo, 0);
  assert.equal((await call('caja', otra)).body.movimientos.length, 0);
  const choque = await call('compras', caja, { ...compra, clienteId: 'socio-leo' });
  assert.equal(choque.status, 409);
  assert.doesNotMatch(JSON.stringify(choque.body), /32123456|Luz/);
  assert.equal((await call('compras', caja, { ...compra, pagado: 900 })).status, 409);
  const mes = (await db.query('SELECT periodo::text, aporte, comision FROM piloto.compras')).rows[0];
  assert.equal(mes.periodo, '2026-12-01'); assert.equal(Number(mes.aporte), 60000); assert.equal(Number(mes.comision), 6000);
  assert.equal((await call('compras', otra, { ...compra, pagado: 600000 })).status, 201);
  assert.equal((await call('billetera', luz)).body.saldo, 81000);
  const nueva = { ...compra, numero: 20, emitido: new Date(+ahora - 86400000).toISOString() };
  assert.equal((await call('compras', caja, { ...nueva, emitido: new Date(+ahora - 86400001).toISOString() })).status, 422);
  assert.equal((await call('compras', caja, { ...nueva, emitido: new Date(+ahora + 1).toISOString() })).status, 422);
  assert.equal((await call('compras', caja, nueva)).status, 201);
  ahora = new Date(+ahora + 1);
  assert.equal((await call('compras', caja, nueva)).status, 200);
  await db.query("UPDATE piloto.cuentas SET nombre='Luz Diaz' WHERE dni='32123457'");
  const ambiguo = await call('socio', caja, { nombre: 'luz díaz' });
  assert.equal(ambiguo.status, 409);
  assert.match(ambiguo.body.error, /DNI/);
  assert.equal((await call('socio', caja, { dni: '32.123.457' })).body.clienteId, 'socio-leo');
  assert.equal((await call('salir', luz, {})).status, 200);
  assert.equal((await call('billetera', luz)).status, 401);

  await t.test('el alta en caja continúa la compra y un DNI concurrente conserva una única billetera', async () => {
    const alta = { dni: '28.123.989', nombre: '  María  Luz ', apellido: 'De la Peña', clave: nuevaClave() };
    assert.equal((await call('clientes', null, alta)).status, 401);
    assert.equal((await call('clientes', leo, alta)).status, 403);
    assert.equal((await call('clientes', caja, { ...alta, apellido: ' ' })).status, 400);
    const claves = [alta.clave, nuevaClave()];
    const intentos = await Promise.all([call('clientes', caja, alta), call('clientes', otra, { ...alta, dni: '28123989', clave: claves[1] })]);
    assert.deepEqual(intentos.map(r => r.status).sort(), [200, 201]);
    const ganador = intentos.findIndex(r => r.status === 201);
    const registrada = intentos[ganador].body.cliente;
    assert.deepEqual(registrada, intentos[1 - ganador].body.cliente);
    assert.equal(intentos[1 - ganador].body.entregarClave, false);
    assert.equal((await call('clientes', caja, { ...alta, clave: claves[ganador] })).body.entregarClave, true);
    assert.equal((await call('ingresar', null, { clave: claves[1 - ganador] })).status, 401);
    assert.deepEqual((await call('socio', caja, { nombre: 'MARIA LUZ DE LA PENA' })).body, registrada);
    const original = await call('clientes', caja, { ...alta, nombre: 'Otra', clave: nuevaClave() });
    assert.equal(original.body.cliente.nombre, 'María Luz De la Peña');
    assert.equal(original.body.entregarClave, false);
    const sesion = await call('ingresar', null, { clave: claves[ganador] });
    assert.equal(sesion.status, 200);
    assert.equal((await call('compras', caja, { ...compra, numero: 31, clienteId: registrada.clienteId })).status, 201);
    assert.equal((await call('billetera', sesion.cookie)).body.saldo, 54000);
  });
  await t.test('cada responsable publica, edita y pausa las promociones de su local', async () => {
    const p = { id: nuevaClave(), titulo: 'Un café', detalle: 'En el salón', sellos: 2, activa: true, revision: 0 };
    assert.equal((await call('promociones', leo, p)).status, 403);
    for (const sellos of [0, -1, 1.5]) assert.equal((await call('promociones', caja, { ...p, sellos })).status, 400);
    const primera = (await call('promociones', caja, p)).body;
    assert.equal(primera.revision, 1);
    assert.deepEqual((await call('promociones', caja, p)).body, primera);
    assert.equal((await call('promociones', otra, { ...primera, activa: false })).status, 404);
    assert.deepEqual((await call('promociones', otra)).body, []);
    const ofertas = (await call('billetera', leo)).body.promociones;
    assert.deepEqual(ofertas.map(x => [x.local, x.sellos, x.detalle]), [['Café Bruma', 2, 'En el salón']]);
    const editada = (await call('promociones', caja, { ...primera, sellos: 3 })).body;
    assert.equal(editada.revision, 2);
    assert.equal((await call('promociones', caja, { ...primera, sellos: 4 })).status, 409);
    await call('promociones', caja, { ...editada, activa: false });
    assert.deepEqual((await call('billetera', leo)).body.promociones, []);
    await db.query("UPDATE piloto.cuentas SET gestiona_promociones=false WHERE id='caja-ombu'");
    assert.equal((await call('promociones', otra, p)).status, 403);
  });

  await t.test('el DNI permite pedir un descuento, sólo el cliente aprueba y dos cobros no gastan el último sello dos veces', async () => {
    const inicio = { id: nuevaClave(), dni: '32123457', sellos: 1, tipo: 'Ticket', numero: 501, total: 600000 };
    const pago = await call('compras', caja, { ...compra, clienteId:'socio-leo', numero:501 });
    assert.equal(pago.status,201);
    const pedido = await call('canjes', otra, inicio);
    assert.equal(pedido.status,200); assert.equal(pedido.body.estado,'pendiente');
    assert.equal((await call('canjes', otra, inicio)).body.id,inicio.id);
    assert.equal((await call('canjes', otra, { ...inicio, numero:502 })).status,409);
    const billetera = async () => (await call('billetera', leo)).body;
    assert.equal((await billetera()).saldo,54000);
    const confirmar = {id:inicio.id, accion:'confirmar'};
    assert.equal((await call('canjes/resolver', otra, confirmar)).status,403);
    assert.equal((await call('canjes/resolver', await login('socia-luz'), confirmar)).status,404);
    const simultaneo = { ...inicio,id:nuevaClave(),numero:502 };
    assert.equal((await call('canjes', caja, simultaneo)).status,200);
    const resultados = await Promise.all([call('canjes/resolver', leo, confirmar),call('canjes/resolver', leo, {id:simultaneo.id,accion:'confirmar'})]);
    assert.deepEqual(resultados.map(r=>r.status).sort(),[200,409]);
    const ganador = resultados.find(r=>r.status===200).body;
    assert.equal((await call('canjes/resolver', leo, {id:ganador.id,accion:'confirmar'})).status,200);
    const final = await billetera();
    assert.equal(final.saldo,4000);
    assert.equal(final.movimientos.filter(m=>m.credito === -50000).length,1);
    assert.equal(final.movimientos.find(m=>m.credito<0).local,ganador.local);
    const otroId = ganador.id===inicio.id ? simultaneo.id : inicio.id;
    assert.equal((await call('canjes/resolver', leo, {id:otroId,accion:'rechazar'})).body.estado,'rechazado');
    assert.equal((await call('canjes/resolver', leo, {id:otroId,accion:'confirmar'})).status,409);
    assert.equal((await call('canjes', otra,{ ...inicio,id:nuevaClave(),total:49999 })).status,422);
  });

  await t.test('el código se consume en el comercio elegido, con el beneficio autorizado y una sola vez', async () => {
    const cliente = await login('socia-luz');
    const monto = async () => (await call('billetera',cliente)).body.saldo;
    const inicial = await monto();
    const p = (await call('promociones',caja,{id:nuevaClave(),titulo:'Merienda',detalle:'En salón',sellos:1,activa:true,revision:0})).body;
    const inicio = { id:nuevaClave(),localId:'bruma',promoId:p.id,revision:p.revision,sellos:1 };
    const c = (await call('canjes',cliente,inicio)).body;
    assert.equal(typeof c.codigo,'string');
    assert.equal((await call('canjes',cliente,inicio)).body.codigo,c.codigo);
    assert.equal((await call('canjes/caja',caja)).body.canjes.some(x=>x.id===c.id),false);
    assert.equal((await call('canjes/codigo',otra,{codigo:c.codigo})).status,404);
    assert.equal((await call('canjes/codigo',caja,{codigo:c.codigo})).body.titulo,'Merienda');
    const orden = { id:c.id,accion:'confirmar',codigo:c.codigo,tipo:'Ticket',numero:601 };
    assert.equal((await call('canjes/resolver',cliente,orden)).status,403);
    assert.equal((await call('canjes/resolver',caja,{...orden,codigo:''})).status,404);
    assert.equal(await monto(),inicial);
    assert.equal((await call('canjes/resolver',caja,orden)).body.estado,'confirmado');
    assert.equal((await call('canjes/resolver',caja,orden)).status,200);
    assert.equal((await call('canjes/resolver',caja,{...orden,numero:602})).status,409);
    assert.equal(await monto(),inicial-50000);
    const nuevo = async () => (await call('canjes',cliente,{...inicio,id:nuevaClave()})).body;
    const pausado = await nuevo();
    await call('promociones',caja,{...p,activa:false});
    assert.equal((await call('canjes/resolver',caja,{...orden,id:pausado.id,codigo:pausado.codigo})).status,409);
    assert.equal((await call('canjes/resolver',cliente,{id:pausado.id,accion:'cancelar'})).body.estado,'cancelado');
    const libre = (await call('canjes',cliente,{id:nuevaClave(),localId:'bruma',sellos:1})).body;
    const descuento = {...orden,id:libre.id,codigo:libre.codigo,numero:608,total:49000};
    assert.equal((await call('canjes/resolver',caja,descuento)).status,409);
    ahora = new Date(+ahora + 5*60000);
    assert.equal((await call('canjes/resolver',caja,{...descuento,total:50000})).status,410);
    assert.equal((await call('canjes/codigo',caja,{codigo:libre.codigo})).body.estado,'vencido');
    assert.equal(await monto(),inicial-50000);
  });

  await t.test('el ticket sólo suma crédito por el importe pagado en dinero después del descuento', async () => {
    const clave = nuevaClave();
    const alta = (await call('clientes', caja, {dni:'24111444', nombre:'Sol', apellido:'Paz', clave})).body.cliente;
    const persona = (await call('ingresar',null,{clave})).cookie;
    const compraSol = { ...compra, clienteId:alta.clienteId, numero:730 };
    assert.equal((await call('compras',caja,compraSol)).status,201);
    const datos = { id:nuevaClave(), dni:'24111444', tipo:'Ticket',numero:731,total:600000,sellos:1 };
    assert.equal((await call('canjes',otra,datos)).status,200);
    assert.equal((await call('canjes/resolver',persona,{id:datos.id,accion:'confirmar'})).status,200);
    const compraLocal = {...compraSol,numero:731,pagado:600000};
    assert.equal((await call('compras',otra,compraLocal)).status,422);
    assert.equal((await call('compras',otra,{...compraLocal,pagado:550000})).status,201);
    assert.equal((await call('billetera',persona)).body.saldo,28750);
    assert.equal((await call('compras',caja,{...compraSol,numero:732})).status,201);
    const incompatible = {...datos,id:nuevaClave(),numero:732,total:1200000};
    assert.equal((await call('canjes',caja,incompatible)).status,200);
    assert.equal((await call('canjes/resolver',persona,{id:incompatible.id,accion:'confirmar'})).status,409);
  });
});

test('el alta rechaza un DNI repetido aunque esté escrito de otra manera', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'tc-dni-'));
  await assert.rejects(preparar(dir, { locales: [], cuentas: [
    { id: 'a', nombre: 'Ana', dni: '07.123.456' }, { id: 'b', nombre: 'Luis', dni: '7123456' },
  ] }), /DNI único/);
});

test('una cuenta anterior conserva el crédito al vincularle su DNI', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'tc-migracion-'));
  await preparar(dir);
  const archivo = join(dir, 'cuentas.json');
  const config = JSON.parse(await readFile(archivo, 'utf8'));
  const anterior = await abrirBase({ directorio: dir, url: '' });
  try {
    await cargarCuentas(anterior, dir);
    await anterior.query(`INSERT INTO piloto.compras VALUES
      ('00000000-0000-4000-8000-000000000001','bruma','caja-bruma','socia-luz','Ticket',1,1,
       now(),now(),CURRENT_DATE,1200000,60000,6000,54000)`);
    await anterior.query('ALTER TABLE piloto.cuentas DROP COLUMN dni');
    await anterior.query('ALTER TABLE piloto.cuentas ADD COLUMN socio text UNIQUE');
    await anterior.query("UPDATE piloto.cuentas SET socio='anterior-' || id WHERE local_id IS NULL");
    await anterior.query('ALTER TABLE piloto.cuentas ADD CHECK ((local_id IS NULL) <> (socio IS NULL))');
  } finally { await anterior.close(); }
  const db = await abrirBase({ directorio: dir, url: '' });
  t.after(() => db.close());
  const cuentasAnteriores = config.cuentas.map(({ dni, ...c }) => dni ? { ...c, socio: 'anterior-' + c.id } : c);
  await writeFile(archivo, JSON.stringify({ ...config, cuentas: cuentasAnteriores }));
  await cargarCuentas(db, dir);
  assert.equal((await db.query("SELECT dni FROM piloto.cuentas WHERE id='socia-luz'")).rows[0].dni, null);
  await writeFile(archivo, JSON.stringify(config));
  await cargarCuentas(db, dir);
  await cargarCuentas(db, dir);
  const saldo = await db.query('SELECT sum(c.credito) AS saldo FROM piloto.compras c JOIN piloto.cuentas a ON a.id=c.cliente_id WHERE a.dni=$1', ['32123456']);
  assert.equal(Number(saldo.rows[0].saldo), 54000);
});
