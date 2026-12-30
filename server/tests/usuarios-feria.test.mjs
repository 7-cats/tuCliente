import assert from 'node:assert/strict';
import { randomBytes, scryptSync } from 'node:crypto';
import { test } from 'node:test';
import { mkdtemp, realpath, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { accesos, instalar } from '../../feria/backend.mjs';
import { servidor } from '../../feria/piloto.mjs';
import { digest, nuevaClave } from '../accesos.mjs';
import { abrirBase } from '../db.mjs';

// Servidor efímero con una base propia. Cada navegador conserva sus cookies entre solicitudes.
async function entorno(t, { disco = false, google = null, preparar } = {}) {
  const tmp = await realpath(tmpdir());
  const directorio = disco ? await mkdtemp(join(tmp, 'tucliente-usuarios-')) : undefined;
  const usuarios = accesos();
  let app, db, base;
  async function iniciar() {
    db = await abrirBase({ url: '', memoria: !disco, directorio });
    await preparar?.(db);
    await instalar(db, usuarios);
    app = servidor(db, '', { google });
    await new Promise((ok) => app.listen(0, '127.0.0.1', ok));
    base = 'http://127.0.0.1:' + app.address().port + '/api/';
  }
  async function parar() {
    if (app?.listening) await new Promise((ok) => app.close(ok));
    await db?.close();
    db = null;
  }
  t.after(async () => {
    await parar();
    if (directorio) {
      assert.equal(dirname(await realpath(directorio)), tmp);
      await rm(directorio, { recursive: true });
    }
  });
  await iniciar();

  function navegador() {
    const cookies = new Map();
    async function api(ruta, datos, esperado = 200) {
      const res = await fetch(base + ruta, {
        headers: {
          'Content-Type': 'application/json',
          cookie: [...cookies].map(([k, v]) => k + '=' + v).join('; '),
        },
        ...(datos && { method: 'POST', body: JSON.stringify(datos) }),
      });
      const texto = await res.text();
      assert.equal(res.status, esperado, ruta + ' devolvió HTTP ' + res.status);
      assert.doesNotMatch(
        texto,
        /"(?:password_hash|clave_hash|google_sub|password|actual|sesion)"\s*:|scrypt-/,
      );
      for (const secreto of [datos?.password, datos?.actual, datos?.clave]) {
        if (secreto?.length >= 10) assert.ok(!texto.includes(secreto), 'La respuesta expuso una credencial');
      }
      for (const linea of res.headers.getSetCookie()) {
        const [k, v] = linea.split(';')[0].split('=');
        if (!v || /Max-Age=0\b/i.test(linea)) cookies.delete(k);
        else {
          assert.match(linea, /HttpOnly/i);
          assert.match(linea, /SameSite=Strict/i);
          assert.ok(!texto.includes(v));
          cookies.set(k, v);
        }
      }
      return JSON.parse(texto);
    }
    return {
      api,
      estado: (codigo) => api('feria', null, codigo),
      tarjeta: (id, codigo) => api('ingresar', { clave: usuarios.find((u) => u.id === id).clave }, codigo),
      entrar: (datos, codigo) => api('feria/ingresar', datos, codigo),
      guardar: (datos, codigo) => api('feria/credenciales', datos, codigo),
      operar: (datos, codigo) => api('feria', { ed: 1, ...datos }, codigo),
    };
  }
  return {
    navegador,
    consulta: (sql, args) => db.query(sql, args),
    async reiniciar() {
      await parar();
      await iniciar();
    },
  };
}

test('Usuarios · migrar el esquema anterior conserva la contraseña, la cuenta y la identidad de Google', async (t) => {
  const password = nuevaClave(),
    sal = randomBytes(16);
  const clave = scryptSync(password, sal, 32, { N: 32768, r: 8, p: 3, maxmem: 48 * 1024 * 1024 });
  const hash = ['scrypt-32768-8-3', sal.toString('base64url'), clave.toString('base64url')].join('$');
  const email = 'original@example.test';
  const { navegador, consulta } = await entorno(t, {
    async preparar(db) {
      await db.query(`CREATE TABLE piloto.feria_cuentas (
        cuenta_id text PRIMARY KEY REFERENCES piloto.cuentas(id),
        email text UNIQUE NOT NULL CHECK (email = lower(btrim(email))),
        password_hash text, google_sub text UNIQUE,
        CHECK (password_hash IS NOT NULL OR google_sub IS NOT NULL)
      )`);
      await db.query("INSERT INTO piloto.cuentas(id,nombre,clave_hash) VALUES('vieja','Visitante',$1)", [
        digest(nuevaClave()),
      ]);
      await db.query("INSERT INTO piloto.feria_cuentas VALUES('vieja',$1,$2,'google-prueba')", [email, hash]);
    },
  });
  const original = navegador();
  await original.entrar({ email, password });
  const { cuenta, billetera, acceso } = await original.estado();
  assert.equal(acceso, 'ambos');
  assert.equal(cuenta.usuario, null);
  await original.guardar({ actual: password, referencia: cuenta.referencia, usuario: 'sol.feria' });
  const copia = navegador();
  await copia.entrar({ usuario: 'sol.feria', password });
  assert.equal((await copia.estado()).billetera, billetera);
  const { rows } = await consulta(
    `SELECT cuenta_id FROM piloto.feria_cuentas
    WHERE password_hash=$1 AND google_sub='google-prueba' AND email=$2`,
    [hash, email],
  );
  assert.deepEqual(rows, [{ cuenta_id: 'vieja' }]);
});

test('Usuarios · todos los roles del personal activan su cuenta y conservan permisos tras reiniciar', async (t) => {
  const { navegador, consulta, reiniciar } = await entorno(t, { disco: true });
  const roles = [
    ['superadmin', 'Superadmin'],
    ['organizacion', 'Organización'],
    ['p01r', 'Responsable'],
    ['p01c', 'Caja'],
  ];
  const password = nuevaClave();
  for (const [usuario, rol] of roles) {
    const titular = navegador(),
      otro = navegador();
    await titular.tarjeta(usuario);
    await otro.tarjeta(usuario);
    const antes = await titular.estado();
    assert.equal(antes.role, rol);
    assert.equal(antes.cuenta.usuario, usuario);
    assert.equal(antes.cuenta.tienePassword, false);
    assert.ok(antes.cuenta.referencia);
    const alta = { usuario, referencia: antes.cuenta.referencia, password };
    await titular.guardar({ ...alta, usuario: 'invitado01' }, 403);
    await titular.guardar({ ...alta, password: 'corta' }, 400);
    await titular.guardar(alta);
    assert.equal((await titular.estado()).cuenta.tienePassword, true);
    await otro.estado(401);
    await otro.tarjeta(usuario, 401);
  }
  await reiniciar();
  const { rows } = await consulta(
    'SELECT usuario,password_hash FROM piloto.feria_cuentas WHERE cuenta_id=ANY($1::text[])',
    [roles.map(([id]) => id)],
  );
  assert.equal(rows.length, roles.length);
  assert.equal(new Set(rows.map((r) => r.password_hash)).size, roles.length);
  assert.ok(rows.every((r) => r.password_hash.startsWith('scrypt-') && !r.password_hash.includes(password)));
  for (const [usuario, rol] of roles) {
    const cliente = navegador();
    await cliente.tarjeta(usuario, 401);
    await cliente.entrar({ usuario: usuario.toUpperCase(), password });
    const s = await cliente.estado();
    assert.equal(s.role, rol);
    assert.equal(s.cuenta.usuario, usuario);
    assert.equal(s.monthly?.rows.length, rol === 'Superadmin' ? 15 : rol === 'Responsable' ? 1 : undefined);
    if (rol === 'Caja' || rol === 'Responsable') assert.equal(s.i, 0);
  }
  await consulta("UPDATE piloto.locales SET activo=false WHERE id='p01'");
  await navegador().entrar({ usuario: 'p01c', password }, 401);
  await consulta("UPDATE piloto.cuentas SET habilitada=false WHERE id='organizacion'");
  await navegador().entrar({ usuario: 'organizacion', password }, 401);
});

test('Usuarios · cambiar la contraseña requiere la sesión correcta e invalida las demás', async (t) => {
  const { navegador } = await entorno(t);
  const uno = navegador(),
    dos = navegador();
  const usuario = 'p02r',
    password = nuevaClave(),
    nueva = nuevaClave();
  await uno.tarjeta(usuario);
  await uno.guardar({ usuario, password, referencia: (await uno.estado()).cuenta.referencia });
  await dos.entrar({ usuario, password });
  const cambio = {
    usuario,
    actual: password,
    password: nueva,
    referencia: (await uno.estado()).cuenta.referencia,
  };
  await dos.guardar(cambio, 409);
  await uno.guardar({ ...cambio, actual: nuevaClave() }, 401);
  await uno.guardar({ ...cambio, password: 'x'.repeat(129) }, 400);
  assert.equal((await dos.estado()).i, 1);
  await uno.guardar(cambio);
  assert.equal((await uno.estado()).role, 'Responsable');
  await dos.estado(401);
  await dos.entrar({ usuario, password }, 401);
  await dos.entrar({ usuario, password: nueva });
  assert.equal((await dos.estado()).i, 1);
  const visitante = navegador();
  await visitante.api('feria/invitado', {});
  const { billetera } = await visitante.estado();
  await visitante.entrar({ usuario, password: nueva }, 409);
  await visitante.entrar({ usuario, password: nueva, billetera });
  assert.equal((await visitante.estado()).role, 'Responsable');
  await visitante.api('salir', {});
  assert.equal((await visitante.estado()).billetera, billetera);
});

test('Usuarios · el invitado conserva su saldo al elegir un usuario y entra en otro celular', async (t) => {
  const { navegador } = await entorno(t);
  const v = navegador(),
    caja = navegador(),
    otro = navegador();
  const cuenta = { usuario: 'Luna.01', password: nuevaClave() };
  await v.api('feria/invitado', {});
  const { billetera } = await v.estado();
  await v.guardar(cuenta, 403);
  await caja.tarjeta('p01c');
  await v.operar({ kind: 'join', i: 0 });
  const [{ id }] = (await caja.estado()).queue;
  await caja.operar({ kind: 'request', i: 0, id, n: 0, price: 1200000 });
  await v.operar({ kind: 'approve', i: 0, id });
  const antes = await v.estado();
  assert.equal(antes.credit, 60000);
  for (const usuario of ['superadmin', 'ORGANIZACION', 'P01r', 'p15c', 'ab', 'dos palabras', 'a'.repeat(33)])
    await v.api('feria/registrar', { ...cuenta, usuario, billetera }, 400);
  await v.api('feria/registrar', { ...cuenta, billetera, admin: true, local_id: 'p01' });
  const nombre = { ...cuenta, usuario: 'luna.01' };
  await otro.api('feria/registrar', nombre, 409);
  await otro.entrar(nombre);
  await otro.guardar(
    { usuario: 'otra', actual: nombre.password, referencia: (await otro.estado()).cuenta.referencia },
    403,
  );
  for (const cliente of [v, otro]) {
    const estado = await cliente.estado();
    assert.equal(estado.role, 'Visitante');
    assert.equal(estado.cuenta.usuario, nombre.usuario);
    assert.equal(estado.cuenta.correo, false);
    assert.equal(estado.billetera, billetera);
    assert.equal(estado.credit, antes.credit);
    assert.deepEqual(estado.history, antes.history);
    await cliente.operar({ kind: 'close' }, 403);
  }
  await otro.operar({ kind: 'join', i: 0 });
  assert.ok(!JSON.stringify(await caja.estado()).includes(nombre.usuario));
});

test('Usuarios · la billetera con correo conserva su ingreso y puede sumar un alias único', async (t) => {
  const { navegador } = await entorno(t);
  const v = navegador();
  const datos = { email: 'luna@example.test', password: nuevaClave() };
  await v.api('feria/registrar', datos);
  const inicial = await v.estado();
  assert.equal(inicial.cuenta.usuario, null);
  assert.equal(inicial.cuenta.correo, true);
  const alias = { usuario: 'luna', referencia: inicial.cuenta.referencia, actual: datos.password };
  await v.guardar({ ...alias, actual: nuevaClave() }, 401);
  await v.guardar(alias);
  for (const acceso of [datos, { usuario: 'LUNA', password: datos.password }]) {
    const segundo = navegador();
    await segundo.entrar(acceso);
    const s = await segundo.estado();
    assert.equal(s.cuenta.usuario, alias.usuario);
    assert.equal(s.billetera, inicial.billetera);
  }
  const ajeno = navegador();
  await ajeno.api('feria/registrar', { email: 'sol@example.test', password: datos.password });
  await ajeno.guardar({ ...alias, referencia: (await ajeno.estado()).cuenta.referencia }, 409);
  assert.equal((await ajeno.estado()).cuenta.usuario, null);
  await v.guardar({ ...alias, usuario: null, referencia: (await v.estado()).cuenta.referencia });
  const tercero = navegador();
  await tercero.entrar({ usuario: alias.usuario, password: datos.password }, 401);
  await tercero.entrar(datos);
  assert.equal((await tercero.estado()).billetera, inicial.billetera);
});

test('Usuarios · una cuenta de Google puede agregar usuario y contraseña sin perder el acceso original', async (t) => {
  const google = {
    clientId: 'ensayo.apps.googleusercontent.com',
    iniciar: () => ({ cookie: nuevaClave(), nonce: nuevaClave() }),
    verificar: async () => ({ email: 'sol@example.test', sub: 'google-ensayo' }),
  };
  const { navegador } = await entorno(t, { google });
  async function conGoogle() {
    const v = navegador();
    await v.api('feria/google/iniciar', { modo: 'entrar' });
    await v.api('feria/google', { modo: 'entrar', credential: 'simulada' });
    return v;
  }
  const v = await conGoogle();
  const { billetera, cuenta } = await v.estado();
  assert.equal(cuenta.usuario, null);
  assert.equal(cuenta.tienePassword, false);
  const datos = { usuario: 'sol_luna', password: nuevaClave() };
  await v.guardar({ ...datos, referencia: cuenta.referencia });
  const celular = navegador();
  await celular.entrar(datos);
  for (const cliente of [celular, await conGoogle()]) {
    const s = await cliente.estado();
    assert.equal(s.acceso, 'ambos');
    assert.equal(s.billetera, billetera);
    assert.equal(s.cuenta.usuario, datos.usuario);
    assert.equal(s.cuenta.tienePassword, true);
  }
});
