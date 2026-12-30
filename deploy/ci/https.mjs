// Smoke test exclusivo para compose.ensayo.yaml. No recibe un dominio ni usa la base local del piloto.
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { request } from 'node:https';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

const carpeta = process.argv[2];
const revision = process.env.FERIA_RELEASE || 'dev';
const ca = await readFile(join(carpeta, 'test.crt'));
const cartas = await readFile(join(carpeta, 'Accesos.html'), 'utf8');
const claves = Array.from(
  cartas.matchAll(/href="https:\/\/feria\.test\/#acceso=([a-zA-Z0-9_-]{32})"/g),
  (m) => m[1],
);
assert.equal(claves.length, 31);
const privada = await readFile(join(carpeta, 'Superadmin.html'), 'utf8');
const claveRed = privada.match(/#acceso=([a-zA-Z0-9_-]{32})/u)?.[1];
assert.ok(claveRed && !cartas.includes(claveRed));
function sesion() {
  const cookies = new Map();
  return async function llamar(path, body, status = 200, origin = 'https://feria.test') {
    const r = await new Promise((ok, fail) => {
      const req = request(
        {
          hostname: '127.0.0.1',
          port: Number(process.env.FERIA_TEST_PORT || 24443),
          servername: 'feria.test',
          ca,
          path,
          method: body ? 'POST' : 'GET',
          timeout: 10000,
          headers: {
            Host: 'feria.test',
            Origin: origin,
            'Content-Type': 'application/json',
            Cookie: [...cookies].map(([k, v]) => k + '=' + v).join('; '),
          },
        },
        ok,
      );
      req.on('error', fail);
      req.on('timeout', () => req.destroy(Error('Timeout en ' + path)));
      req.end(body ? JSON.stringify(body) : undefined);
    });
    let text = '';
    r.setEncoding('utf8');
    for await (const chunk of r) text += chunk;
    assert.equal(r.statusCode, status, path + ' HTTP ' + r.statusCode);
    assert.ok(r.headers['strict-transport-security']);
    if (path === '/healthz' || path === '/deploy-revision.txt') {
      assert.equal(r.headers['cache-control'], 'no-store');
      assert.equal(r.headers['x-content-type-options'], 'nosniff');
      assert.ok(r.headers['content-security-policy']);
    }
    if (path === '/healthz') {
      assert.equal(r.headers['x-sevencats-runtime'], 'docker-rootless');
      assert.equal(r.headers['x-sevencats-release'], revision.slice(0, 12));
    }
    for (const line of r.headers['set-cookie'] ?? []) {
      for (const flag of ['Secure', 'HttpOnly', 'SameSite=Strict'])
        assert.ok(line.includes(flag), 'Falta ' + flag);
      const [k, v] = line.split(';')[0].split('=');
      if (v) cookies.set(k, v);
      else cookies.delete(k);
    }
    return r.headers['content-type']?.includes('application/json') ? JSON.parse(text) : text;
  };
}
const v = sesion(),
  a = sesion(),
  b = sesion(),
  org = sesion(),
  red = sesion();
const html = await v('/');
assert.equal(await v('/deploy-revision.txt'), revision + '\n');
assert.equal(await v('/healthz'), 'ok\n');
assert.ok(html.includes('/feria.js') && !html.includes('#acceso='));
assert.ok((await v('/feria.js')).includes('feria/invitado'));
assert.equal((await v('/health/ready')).ok, true);
for (const path of ['/Accesos.html', '/Superadmin.html', '/feria.env', '/api/feria/alta', '/.env', '/staff_hashes'])
  await v(path, null, 404);
await v('/api/feria', null, 401);
await v('/api/feria/invitado', {}, 403, 'https://otra.test');
await v('/api/feria/invitado', {});
await a('/api/ingresar', { clave: claves[2] });
await b('/api/ingresar', { clave: claves[4] });
await org('/api/ingresar', { clave: claves[0] });
await red('/api/ingresar', { clave: claveRed });
assert.equal((await org('/api/feria')).monthly, undefined);
const inicioRed = await red('/api/feria');
assert.equal(inicioRed.role, 'Superadmin');
assert.equal(inicioRed.cuenta.usuario, 'superadmin');
assert.equal(inicioRed.cuenta.tienePassword, false);
const accesoRed = { usuario: inicioRed.cuenta.usuario, password: randomBytes(24).toString('base64url') };
await red('/api/feria/credenciales', { ...accesoRed, referencia: inicioRed.cuenta.referencia });
await red('/api/salir', {});
await red('/api/ingresar', { clave: claveRed }, 401);
await red('/api/feria/ingresar', accesoRed);
const redActivada = await red('/api/feria');
assert.equal(redActivada.role, 'Superadmin');
assert.equal(redActivada.cuenta.tienePassword, true);
await org('/api/feria', {kind:'plan',ed:1,i:0,plan:'feria'},403);
assert.equal((await v('/api/feria')).guest, true);
assert.equal((await a('/api/feria')).role, 'Caja');
async function compra(visitante, i, caja, price, n) {
  const intent = n ? 'redeem' : 'earn';
  await visitante('/api/feria', { kind: 'join', ed: 1, i, n });
  const { queue } = await caja('/api/feria');
  assert.equal(queue.length, 1);
  assert.equal(queue[0].intent, intent);
  assert.equal(queue[0].n, n);
  const id = queue[0].id;
  if (n) {
    await caja('/api/feria', { kind: 'request', ed: 1, i, id, price, n: 0 }, 409);
    await caja('/api/feria', { kind: 'request', ed: 1, i, id, price: 49999, n }, 400);
  }
  await caja('/api/feria', { kind: 'request', ed: 1, i, id, price, n });
  await visitante('/api/feria', { kind: 'approve', ed: 1, i, id });
  await visitante('/api/feria', { kind: 'approve', ed: 1, i, id }, 409);
}
// La compra inicial pertenece al invitado. Al registrarse conserva también el crédito parcial.
await compra(v, 0, a, 1200000, 0);
const antes = await v('/api/feria');
assert.equal(antes.credit, 60000);
assert.ok(antes.billetera);
const cuenta = { email: 'visitante@example.test', password: randomBytes(20).toString('base64url') };
await v('/api/feria/registrar', { ...cuenta, billetera: antes.billetera });
const otro = sesion();
await otro('/api/feria', null, 401);
await otro('/api/feria/ingresar', cuenta);
for (const navegador of [v, otro]) {
  const estado = await navegador('/api/feria');
  assert.equal(estado.guest, false);
  assert.equal(estado.acceso, 'correo');
  assert.equal(estado.billetera, antes.billetera);
  assert.equal(estado.credit, antes.credit);
  assert.deepEqual(estado.history, antes.history);
}
// En el otro navegador la cuenta sin DNI canjea un sello y suma por el importe que paga.
await compra(otro, 1, b, 600000, 1);
assert.equal((await otro('/api/feria')).credit, 37500);
assert.equal((await v('/api/feria')).credit, 37500);
const { summary, monthly } = await red('/api/feria');
assert.equal(monthly.rows[0].due, 1000000);
assert.equal(monthly.rows[1].due, 950000);
assert.equal(monthly.rows[1].discount, 50000);
assert.equal(monthly.rows[1].quota, 522500);
assert.equal(monthly.rows[0].quota, 440000);
assert.equal(summary.fee, 0);
assert.equal(summary.rows[0].neto, 60000);
assert.equal(summary.rows[1].neto, -22500);
const responsable = sesion();
await responsable('/api/ingresar', { clave: claves[1] });
const cuentaCorriente = '/api/feria/cobros';
for (const perfil of [a, org, v]) await perfil(cuentaCorriente, null, 403);
function gestion(panel, kind, valores = {}) {
  const { version, orders } = panel.rows[0];
  return { i: 0, version, ref: orders[0]?.ref ?? '', kind, requestId: randomBytes(16).toString('hex'), ...valores };
}
const alta = await red(cuentaCorriente, gestion(await red(cuentaCorriente), 'activate'));
assert.equal(alta.rows[0].suspended, true);
const aviso = await responsable(cuentaCorriente, gestion(alta, 'report', { note: 'Pago de prueba' }));
assert.equal(aviso.rows.length, 1);
assert.equal(aviso.rows[0].orders[0].paid, 0);
const pago = gestion(aviso, 'payment', { amount: 1000000, id: 'CI-VALIDA-01', date: aviso.today, observed: false });
await red(cuentaCorriente, pago);
await red(cuentaCorriente, pago);
const [local] = (await responsable(cuentaCorriente)).rows;
assert.equal(local.orders[0].paid, 1000000);
assert.equal(local.suspended, false);
assert.equal((await red('/api/feria')).monthly.rows[0].quota, 500000);
console.log('Cobro verificado por HTTPS con permisos, aviso, alta y reintento de transferencia.');
console.log('HTTPS verificado con CA de prueba, roles, registro del invitado, ingreso por correo, canje cruzado y saldos correctos.');
