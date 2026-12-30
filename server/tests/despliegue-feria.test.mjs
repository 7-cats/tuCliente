import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { preparar } from '../../deploy/preparar.mjs';
import { dominio, leerConfiguracion, nombreBase } from '../../deploy/config.mjs';
import { digest } from '../accesos.mjs';
import { servidor } from '../../feria/piloto.mjs';

test('El despliegue exige dominio, base dedicada y secretos fuera de la web', async (t) => {
  const parent = await mkdtemp(join(process.cwd(), '.feria-ci-config-'));
  const dir = join(parent, 'config');
  t.after(async () => {
    assert.equal(dirname(dir), parent);
    await rm(parent, { recursive: true });
  });
  const host = 'feria.test';
  for (const bad of [undefined, 'https://feria.test', '*', '127.0.0.1', 'feria.test/x', 'feria.test:444', ''])
    assert.throws(() => dominio(bad));
  for (const bad of ['postgres', 'feria_test_ci', 'otra', undefined, 'tc_restore_'])
    assert.throws(() => nombreBase(bad));
  assert.equal(nombreBase('tc_restore_20261227'), 'tc_restore_20261227');
  await preparar(host, dir);
  await assert.rejects(() => preparar(host, dir), { code: 'EEXIST' });
  const config = await leerConfiguracion({ FERIA_DOMAIN: host, PGDATABASE: 'tucliente' }, dir);
  assert.equal(config.host, host);
  assert.equal(config.users.length, 32);
  const cards = await readFile(join(dir, 'Accesos.html'), 'utf8');
  const env = await readFile(join(dir, 'feria.env'), 'utf8');
  const hashes = await readFile(join(dir, 'staff_hashes'), 'utf8');
  const keys = Array.from(cards.matchAll(/href="https:\/\/feria\.test\/#acceso=([\w-]{32})"/g), (m) => m[1]);
  assert.equal(new Set(keys).size, 31);
  assert.equal(config.users.filter((a) => a.admin).length, 2);
  config.users
    .filter((a) => a.id !== 'superadmin')
    .forEach((a, i) => {
      assert.equal(a.clave_hash, digest(keys[i]));
      assert.ok(!a.dni && !a.clave && !hashes.includes(keys[i]) && !env.includes(keys[i]));
    });
});

test('Readiness verifica PostgreSQL y el servidor público rechaza orígenes incorrectos', async (t) => {
  const db = {
    query: async () => {
      throw Error('caída simulada');
    },
  };
  const app = servidor(db, null, { host: 'feria.test', secure: true });
  await new Promise((ok) => app.listen(0, '127.0.0.1', ok));
  t.after(() => app.close());
  const origin = 'http://127.0.0.1:' + app.address().port;
  assert.equal((await fetch(origin + '/health/live')).status, 200);
  assert.equal((await fetch(origin + '/health/ready')).status, 503);
  db.query = async () => ({ rows: [{ ed: 1 }] });
  assert.equal((await fetch(origin + '/health/ready')).status, 200);
  assert.equal((await fetch(origin + '/api/feria')).status, 404);
  const { request } = await import('node:http');
  const badOrigin = await new Promise((ok, fail) => {
    const req = request(
      origin + '/api/feria/invitado',
      { method: 'POST', headers: { Host: 'feria.test', Origin: 'http://feria.test' } },
      (r) => {
        r.resume();
        ok(r.statusCode);
      },
    );
    req.on('error', fail);
    req.end();
  });
  assert.equal(badOrigin, 403);
});
