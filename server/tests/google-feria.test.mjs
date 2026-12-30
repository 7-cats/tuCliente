import { test } from 'node:test';
import assert from 'node:assert/strict';
import { exportJWK, generateKeyPair, SignJWT } from 'jose';
import { crearGoogle } from '../../feria/google.mjs';
import { ErrorApi } from '../error-api.mjs';
import { abrirBase } from '../db.mjs';
import { accesos, instalar } from '../../feria/backend.mjs';
import { servidor } from '../../feria/piloto.mjs';

const clientId = '1234567890-ensayo.apps.googleusercontent.com';
const ahora = new Date('2026-12-01T10:00:00Z');
const instante = +ahora / 1000;
const contexto = 'billetera-de-ensayo';
const { publicKey, privateKey } = await generateKeyPair('RS256');
const llave = { ...(await exportJWK(publicKey)), alg: 'RS256', kid: 'ensayo' };
function proveedor() {
  return crearGoogle({
    clientId,
    obtenerCertificados: async (url) => {
      assert.equal(String(url), 'https://www.googleapis.com/oauth2/v3/certs');
      return Response.json({ keys: [llave] });
    },
  });
}
function credencial(nonce, campos = {}, firma = privateKey) {
  return new SignJWT({
    iss: 'https://accounts.google.com',
    aud: clientId,
    sub: 'visitante-de-prueba',
    email: 'Prueba@example.test',
    email_verified: true,
    iat: instante,
    exp: instante + 3600,
    nonce,
    ...campos,
  })
    .setProtectedHeader({ alg: 'RS256', kid: 'ensayo' })
    .sign(firma);
}
const rechazo =
  (status = 401) =>
  (e) =>
    e instanceof ErrorApi && e.status === status;

test('Feria · Google solo se habilita con un identificador web válido', () => {
  assert.equal(crearGoogle(), null);
  assert.equal(crearGoogle({ clientId: '' }), null);
  assert.throws(() => crearGoogle({ clientId: 'otro.invalid' }), /ID de cliente/);
});

test('Feria · Google entrega identidad verificada una sola vez, aun con respuestas simultáneas', async () => {
  const g = proveedor();
  const { cookie, nonce } = g.iniciar(ahora, contexto);
  assert.notEqual(cookie, nonce);
  const token = await credencial(nonce);
  const verificar = () => g.verificar(ahora, contexto, cookie, token);
  const primero = verificar();
  await assert.rejects(verificar(), rechazo());
  assert.deepEqual(await primero, { sub: 'visitante-de-prueba', email: 'prueba@example.test' });
  await assert.rejects(verificar(), rechazo());
});

test('Feria · la respuesta de Google requiere la cookie, el contexto y un intento vigente', async () => {
  const g = proveedor();
  const { cookie, nonce } = g.iniciar(ahora, contexto);
  const token = await credencial(nonce);
  await assert.rejects(g.verificar(ahora, contexto, undefined, token), rechazo());
  await assert.rejects(g.verificar(ahora, 'otra-billetera', cookie, token), rechazo());
  await assert.rejects(g.verificar(ahora, contexto, cookie, token), rechazo());
  const intento = g.iniciar(ahora, contexto);
  await assert.rejects(
    g.verificar(new Date(+ahora + 600_000), contexto, intento.cookie, await credencial(intento.nonce)),
    rechazo(),
  );
});

test('Feria · Google exige firma, audiencia, emisor, vigencia, nonce e identidad válidos', async () => {
  const g = proveedor();
  const otraFirma = await generateKeyPair('RS256');
  for (const campos of [
    { iss: 'https://otro.invalid' },
    { aud: 'otra-app' },
    { azp: 'otra-app' },
    { exp: instante },
    { exp: undefined },
    { iat: instante + 3600 },
    { nonce: 'otro' },
    { email_verified: false },
    { email_verified: 'true' },
    { sub: '' },
    { email: 'sin-dominio' },
    { email: undefined },
  ]) {
    const { cookie, nonce } = g.iniciar(ahora, contexto);
    await assert.rejects(g.verificar(ahora, contexto, cookie, await credencial(nonce, campos)), rechazo());
  }
  const { cookie, nonce } = g.iniciar(ahora, contexto);
  const token = await credencial(nonce, {}, otraFirma.privateKey);
  await assert.rejects(g.verificar(ahora, contexto, cookie, token), rechazo());
});

test('Feria · si el proveedor no está disponible se rechaza el intento sin exponer detalles', async () => {
  const g = crearGoogle({ clientId, obtenerCertificados: async () => new Response('', { status: 503 }) });
  const { cookie, nonce } = g.iniciar(ahora, contexto);
  await assert.rejects(g.verificar(ahora, contexto, cookie, await credencial(nonce)), rechazo(503));
});

// Cada navegador conserva solamente las cookies que recibió de la API.
async function feriaLocal(t, google = proveedor()) {
  const db = await abrirBase({ memoria: true });
  const usuarios = accesos();
  const app = servidor(db, null, { google, secure: true, reloj: () => new Date(ahora) });
  t.after(async () => {
    await new Promise((resolve) => app.close(resolve));
    await db.close();
  });
  await instalar(db, usuarios);
  await new Promise((resolve) => app.listen(0, '127.0.0.1', resolve));
  const base = 'http://127.0.0.1:' + app.address().port + '/api/';
  return function navegador() {
    const cookies = new Map();
    async function api(ruta, datos, codigo = 200) {
      const r = await fetch(base + ruta, {
        headers: {
          'Content-Type': 'application/json',
          cookie: [...cookies].map(([k, v]) => k + '=' + v).join('; '),
        },
        ...(datos && { method: 'POST', body: JSON.stringify(datos) }),
      });
      assert.equal(r.status, codigo, ruta + ' devolvió HTTP ' + r.status);
      for (const linea of r.headers.getSetCookie()) {
        const [nombre, valor] = linea.split(';')[0].split('=');
        assert.ok(/; HttpOnly/i.test(linea) && /; SameSite=Strict/i.test(linea) && /; Secure/i.test(linea));
        if (!valor || /Max-Age=0\b/i.test(linea)) cookies.delete(nombre);
        else {
          if (nombre === 'tc_feria_google') assert.ok(/Max-Age=600\b/.test(linea));
          if (nombre === 'tc_feria') assert.ok(/Max-Age=86400\b/.test(linea));
          cookies.set(nombre, valor);
        }
      }
      return r.json();
    }
    async function iniciar(modo, billetera, campos) {
      const inicio = await api('feria/google/iniciar', { modo, billetera });
      assert.equal(inicio.clientId, clientId);
      assert.ok(inicio.nonce && cookies.has('tc_feria_google'));
      return { modo, billetera, credential: await credencial(inicio.nonce, campos) };
    }
    return {
      cookies,
      api,
      iniciar,
      estado: () => api('feria'),
      google: async (modo, billetera, codigo = 200, campos) =>
        api('feria/google', await iniciar(modo, billetera, campos), codigo),
      personal: (id) => api('ingresar', { clave: usuarios.find((u) => u.id === id).clave }),
      operar: (datos) => api('feria', { ed: 1, ...datos }),
    };
  };
}

test('Feria HTTP · sin Google configurado el ingreso de invitado sigue disponible', async (t) => {
  const navegador = await feriaLocal(t, null);
  const v = navegador();
  const inicio = await v.api('feria/google/iniciar', { modo: 'entrar' });
  assert.deepEqual(inicio, { clientId: null });
  assert.equal(v.cookies.size, 0);
  await v.api('feria/google', { modo: 'entrar' }, 503);
  await v.api('feria/invitado', {});
  const estado = await v.estado();
  assert.equal(estado.googleDisponible, false);
  assert.equal(estado.guest, true);
});

test('Feria HTTP · Google conserva el saldo al registrar y comprueba contexto, permisos y cookie', async (t) => {
  const navegador = await feriaLocal(t);
  const v = navegador(),
    caja = navegador(),
    otro = navegador();
  await caja.personal('p01c');
  await caja.api('feria/google/iniciar', { modo: 'guardar' }, 403);
  await caja.api('feria/google', { modo: 'entrar' }, 403);
  await v.api('feria/invitado', {});
  const { billetera, googleDisponible } = await v.estado();
  assert.ok(billetera && googleDisponible);
  await v.operar({ kind: 'join', i: 0, n: 0 });
  const [{ id }] = (await caja.estado()).queue;
  await caja.operar({ kind: 'request', i: 0, id, price: 1200000, n: 0 });
  await v.operar({ kind: 'approve', i: 0, id });
  const antes = await v.estado();
  assert.equal(antes.credit, 60000);
  await v.api('feria/google/iniciar', { modo: 'guardar', billetera: 'otra' }, 409);
  const intento = await v.iniciar('guardar', billetera);
  await otro.api('feria/google', { ...intento, billetera: null }, 401);
  await v.api('feria/google', { ...intento, modo: 'entrar' }, 401);
  await v.api('feria/google', intento, 401);
  await v.google('guardar', billetera, 401, { email_verified: false });
  assert.equal((await v.estado()).guest, true);
  assert.ok(v.cookies.has('tc_feria_inv') && !v.cookies.has('tc_feria'));
  assert.deepEqual(await v.google('guardar', billetera), { ok: true });
  assert.deepEqual([...v.cookies.keys()], ['tc_feria']);
  const despues = await v.estado();
  assert.equal(despues.guest, false);
  assert.equal(despues.acceso, 'google');
  assert.equal(despues.billetera, billetera);
  assert.equal(despues.credit, antes.credit);
  assert.deepEqual(despues.history, antes.history);
  await v.api('salir', {});
  await v.api('feria', null, 401);
  // El identificador del proveedor sigue siendo el mismo aunque cambie el correo.
  await otro.google('entrar', null, 200, { email: 'otro@example.test' });
  assert.equal((await otro.estado()).billetera, billetera);
  await otro.operar({ kind: 'join', i: 0, n: 1 });
  const [turno] = (await caja.estado()).queue;
  assert.equal(turno.n, 1);
  assert.ok(!JSON.stringify(turno).includes('@example.test'));
  await caja.operar({ kind: 'request', i: 0, id: turno.id, price: 50000, n: 1 });
  await otro.operar({ kind: 'approve', i: 0, id: turno.id });
  assert.equal((await otro.estado()).credit, 10000);
});

test('Feria HTTP · vincular Google exige iniciar sesión y no absorbe otra billetera invitada', async (t) => {
  const navegador = await feriaLocal(t);
  const titular = navegador(),
    invitado = navegador();
  const registro = { email: 'prueba@example.test', password: 'contraseña ficticia de prueba' };
  await titular.api('feria/registrar', registro);
  const cuenta = await titular.estado();
  assert.equal(cuenta.acceso, 'correo');
  await invitado.api('feria/invitado', {});
  const visita = await invitado.estado();
  await invitado.google('vincular', visita.billetera, 403);
  await invitado.google('entrar', visita.billetera, 409);
  assert.equal((await invitado.estado()).billetera, visita.billetera);
  await titular.google('vincular', cuenta.billetera, 409, { email: 'otro@example.test' });
  assert.equal((await titular.estado()).acceso, 'correo');
  const sesionOriginal = titular.cookies.get('tc_feria');
  await titular.google('vincular', cuenta.billetera);
  assert.equal(titular.cookies.get('tc_feria'), sesionOriginal);
  assert.ok(!titular.cookies.has('tc_feria_google'));
  assert.equal((await titular.estado()).acceso, 'ambos');
  await titular.api('salir', {});
  await titular.api('feria/ingresar', registro);
  assert.equal((await titular.estado()).billetera, cuenta.billetera);
  await invitado.google('entrar', visita.billetera, 409, { sub: 'otra-identidad' });
  await invitado.google('guardar', visita.billetera, 409);
  await invitado.operar({ kind: 'join', i: 0, n: 0 });
  await invitado.google('entrar', visita.billetera, 409);
  const [turno] = (await invitado.estado()).queue;
  await invitado.operar({ kind: 'cancel', id: turno.id });
  await invitado.google('entrar', visita.billetera);
  assert.ok(invitado.cookies.has('tc_feria') && invitado.cookies.has('tc_feria_inv'));
  assert.ok(!invitado.cookies.has('tc_feria_google'));
  assert.equal((await invitado.estado()).billetera, cuenta.billetera);
  await invitado.api('salir', {});
  const recuperada = await invitado.estado();
  assert.equal(recuperada.guest, true);
  assert.equal(recuperada.billetera, visita.billetera);
});
