// Ensayo reproducible con la API del piloto, sin claves ni base del usuario.
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { mkdtemp, readFile, unlink, rmdir, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { abrirBase } from '../server/db.mjs';
import { cargarCuentas, nuevaClave, preparar } from '../server/accesos.mjs';
import { crearApi } from '../server/api.mjs';
import { asignarCobro, instalarConciliacion, verificarIngreso } from '../server/conciliacion.mjs';

const periodo = '2026-11';
const dni = '32123456';
const db = await abrirBase({ memoria: true });
let ahora = new Date('2026-11-30T09:30:00-03:00');
const api = crearApi(db, { reloj: () => new Date(+ahora) });
const server = createServer((req,res) => api(req,res,new URL(req.url,'http://localhost')));
const dir = await mkdtemp(join(tmpdir(),'tucliente-ensayo-'));
try {
  const cuentas = await preparar(dir, {
    locales: [{ id:'bruma', nombre:'Café Bruma', punto:1 }, { id:'ombu', nombre:'Librería Ombú', punto:1 }],
    cuentas: [
      { id:'a', nombre:'Caja Bruma', local:'bruma', gestionaPromociones:true },
      { id:'b', nombre:'Caja Ombú', local:'ombu', gestionaPromociones:true },
      { id:'luz', nombre:'Luz Díaz', dni },
    ],
  });
  await cargarCuentas(db,dir);
  await instalarConciliacion(db);
  // Valores ficticios para probar el cotejo. Nunca se suministra un destino bancario al navegador.
  const cuitOrigen = '30000000001', cuitReceptor = '30000000003', cvu = '0000000000000000000001';
  await db.query("UPDATE piloto.locales SET cuit=$1 WHERE id='bruma'",[cuitOrigen]);
  server.listen(0,'127.0.0.1');
  await once(server,'listening');
  const url = 'http://127.0.0.1:' + server.address().port + '/api/';
  const sesiones = new Map();
  async function pedir(persona,ruta,datos) {
    const res = await fetch(url + ruta, { method: datos ? 'POST' : 'GET', body: JSON.stringify(datos),
      headers: { 'Content-Type':'application/json', Cookie: sesiones.get(persona) || '' } });
    const body = await res.json();
    assert.ok(res.ok,ruta + ' · ' + body.error);
    if (ruta === 'ingresar') sesiones.set(persona,res.headers.get('set-cookie').split(';')[0]);
    return body;
  }
  for (const { id,clave } of cuentas) await pedir(id,'ingresar',{ clave });
  const saldos = [];
  async function saldo(esperado) {
    const { saldo } = await pedir('luz','billetera');
    assert.equal(saldo,esperado);
    saldos.push(saldo);
  }
  const ticket = numero => ({ tipo:'Ticket', numero, clienteId:'luz', emitido:ahora.toISOString() });
  await saldo(0);
  await pedir('a','compras',{ ...ticket(101), pagado:1000000 });
  await saldo(45000);
  ahora = new Date('2026-11-30T13:45:00-03:00');
  await pedir('a','compras',{ ...ticket(102), pagado:4000000 });
  await saldo(225000);
  ahora = new Date('2026-11-30T17:20:00-03:00');
  const id = nuevaClave();
  await pedir('b','canjes',{ ...ticket(501), id, dni, sellos:4, total:1200000 });
  await pedir('luz','canjes/resolver',{ id, accion:'confirmar' });
  await saldo(25000);
  ahora = new Date('2026-11-30T17:21:00-03:00');
  await pedir('b','compras',{ ...ticket(501), pagado:1000000 });
  await saldo(70000);

  ahora = new Date('2026-12-01T08:00:00-03:00');
  const cierre = await pedir('admin','liquidaciones/cerrar',{ periodo });
  const ruta = 'liquidaciones?periodo=' + periodo;
  for (const [persona,local,neto] of [['a','bruma',250000],['b','ombu',-150000]]) {
    const vista = await pedir(persona,ruta);
    assert.equal(vista.locales.length,1);
    assert.equal(vista.locales[0].id,local);
    assert.equal(vista.locales[0].neto,neto);
  }
  await asignarCobro(db,{ periodo,localId:'bruma',cvu,cuitReceptor,desde:ahora });
  ahora = new Date('2026-12-01T08:15:00-03:00');
  const operacion = { estado:'acreditada', direccion:'entrada', moneda:'ARS', centavos:250000,
    cvu, cuitReceptor, cuitOrigen, fecha:ahora.toISOString() };
  const pruebas = [];
  async function probar(nombre,operacionId,cambio,esperado) {
    const proveedor = { consultar: async id => cambio === null ? null : { id,...operacion,...cambio } };
    const resultado = await verificarIngreso(db,proveedor,operacionId,ahora);
    assert.equal(resultado.estado,esperado);
    const { totales } = await pedir('admin',ruta);
    pruebas.push({ nombre, estado:resultado.estado, motivo:resultado.motivo, pendiente:totales.aCobrar });
  }
  // Variantes aisladas de la consulta. Los casos en revisión no se aplican al libro del cierre.
  await probar('Sin confirmar','MOV01',null,'pendiente');
  await probar('Otro CUIT','MOV02',{ cuitOrigen:'30000000002' },'revision');
  await probar('Otro CVU','MOV03',{ cvu:'0000000000000000000002' },'revision');
  await probar('Pago de $2.400','MOV04',{ centavos:240000 },'revision');
  await probar('Pago de $2.600','MOV05',{ centavos:260000 },'revision');
  assert.ok(pruebas.every(p => p.pendiente === 250000));
  await probar('Pago exacto','MOV01',{},'aplicada');
  await probar('Aviso repetido','MOV01',{},'duplicada');
  await probar('Segundo pago','MOV06',{},'revision');
  const cobro = await pedir('admin',ruta);
  assert.equal(cobro.totales.cobrados,250000);
  assert.equal(cobro.totales.aPagar,150000);
  assert.equal((await pedir('a',ruta)).locales[0].referencia,'ENSAYO-MOV01');
  assert.equal((await pedir('b',ruta)).locales[0].referencia,null);
  ahora = new Date('2026-12-01T08:30:00-03:00');
  // El piloto registra un egreso simulado. Este script no tiene acceso bancario.
  const final = await pedir('admin','liquidaciones/conciliar',{
    periodo, localId:'ombu', neto:-150000, referencia:'ENSAYO-EGRESO',
  });
  await saldo(70000);
  assert.deepEqual(final.cobertura,{ billeteras:70000, fondos:70000, pagos:0, cobros:0 });
  const t = final.totales;
  assert.equal(t.comisionConciliada,30000);
  assert.equal(t.cobrados - t.pagados,t.comisionConciliada + t.fondosTerceros);
  const informe = { periodo, unidad:'centavos ARS', saldos, pruebas,
    etapas:[cierre,cobro,final].map(e => e.totales),
    locales:final.locales.map(({nombre,aportes,canjes,comision,neto}) => ({nombre,aportes,canjes,comision,neto})) };
  if (process.argv[2]) {
    const html = await readFile(new URL('./informe-cierre.html',import.meta.url),'utf8');
    await writeFile(process.argv[2],html.replace('/* RESULTADO */',()=>JSON.stringify(informe).replaceAll('<','\\u003c')), { flag:'wx' });
  }
  console.log(JSON.stringify(informe,null,2));
} finally {
  if (server.listening) await new Promise(resolve => server.close(resolve));
  await db.close();
  await unlink(join(dir,'cuentas.json')).catch(e=>{ if (e.code !== 'ENOENT') throw e; });
  await rmdir(dir);
}
