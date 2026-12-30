import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chmod, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { leerConfiguracion } from '../../deploy/config.mjs';
import { preparar } from '../../deploy/preparar.mjs';
import { accesos, instalar } from '../../feria/backend.mjs';
import { cuentasLocales, servidor, tarjetaInterna, tarjetas } from '../../feria/piloto.mjs';
import { digest } from '../accesos.mjs';
import { abrirBase } from '../db.mjs';

async function carpeta(t) {
  const dir = await mkdtemp(join(process.cwd(), '.feria-ci-interna-'));
  t.after(() => rm(dir, { recursive: true }));
  return dir;
}

test('En producción la tarjeta interna queda separada y las 31 credenciales anteriores siguen siendo válidas', async (t) => {
  const dir = join(await carpeta(t), 'config');
  const env = { FERIA_DOMAIN: 'feria.test', PGDATABASE: 'tucliente' };
  await preparar(env.FERIA_DOMAIN, dir);
  const leer = (nombre) => readFile(join(dir, nombre), 'utf8');
  const archivo = join(dir, 'staff_hashes');
  const hashes = JSON.parse(await leer('staff_hashes'));
  const { users } = await leerConfiguracion(env, dir);
  assert.equal(users.length, 32);
  const interna = await leer('Superadmin.html');
  const general = await leer('Accesos.html');
  assert.equal(interna.match(/<code>/g).length, 1);
  assert.equal(general.match(/<code>/g).length, 31);
  const clave = interna.match(/<code>([a-zA-Z0-9_-]{32})<\/code>/)?.[1];
  assert.ok(clave && interna.includes('href="https://feria.test/#acceso=' + clave + '"'));
  assert.ok(!general.includes(clave) && !general.includes('Superadmin'));
  assert.ok(!(await leer('feria.env')).includes(clave) && !(await leer('staff_hashes')).includes(clave));
  assert.ok(users.some((a) => a.id === 'superadmin' && a.admin && a.clave_hash === digest(clave)));
  await chmod(archivo, 0o600);
  delete hashes.superadmin;
  await writeFile(archivo, JSON.stringify(hashes));
  const anterior = await leerConfiguracion(env, dir);
  assert.equal(anterior.users.length, 31);
  assert.ok(anterior.users.every((a) => a.id !== 'superadmin' && a.clave_hash === hashes[a.id]));
  for (const mal of [null, '', hashes.organizacion]) {
    await writeFile(archivo, JSON.stringify({ ...hashes, superadmin: mal }));
    await assert.rejects(() => leerConfiguracion(env, dir), /superadmin|repetidos/);
  }
});

test('Migrar un ensayo local mantiene la sesión de Organización y permite entrar como Superadmin', async (t) => {
  const dir = await carpeta(t);
  const previas = accesos().filter((a) => a.id !== 'superadmin');
  await writeFile(join(dir, 'cuentas.json'), JSON.stringify(previas), { mode: 0o600 });
  const db = await abrirBase({ memoria: true });
  const app = servidor(db, null);
  t.after(async () => {
    app.close();
    await db.close();
  });
  await instalar(db, previas);
  await new Promise((ok) => app.listen(0, '127.0.0.1', ok));
  const origen = 'http://127.0.0.1:' + app.address().port;
  async function entrar(clave) {
    const r = await fetch(origen + '/api/ingresar', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ clave }),
    });
    assert.equal(r.status, 200);
    return r.headers.get('set-cookie').split(';')[0];
  }
  async function rol(cookie) {
    const res = await fetch(origen + '/api/feria', { headers: { cookie } });
    assert.equal(res.status, 200);
    return (await res.json()).role;
  }
  const sesion = await entrar(previas.find((a) => a.id === 'organizacion').clave);
  const actuales = await cuentasLocales(dir);
  await instalar(db, actuales);
  const reinicio = await cuentasLocales(dir);
  assert.ok(JSON.stringify(actuales) === JSON.stringify(reinicio));
  assert.ok(JSON.stringify(actuales.slice(0, -1)) === JSON.stringify(previas));
  assert.equal(tarjetas(actuales, origen).match(/<code>/g).length, 33);
  const interna = tarjetaInterna(reinicio, origen);
  const clave = interna.match(/<code>([a-zA-Z0-9_-]{32})<\/code>/)?.[1];
  assert.ok(clave && !tarjetas(actuales, origen).includes(clave));
  assert.equal(await rol(await entrar(clave)), 'Superadmin');
  assert.equal(await rol(sesion), 'Organización');
  assert.equal((await fetch(origen + '/Superadmin.html')).status, 404);
});
