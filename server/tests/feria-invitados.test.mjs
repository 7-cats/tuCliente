import assert from 'node:assert/strict';
import { test } from 'node:test';
import { accesos, instalar } from '../../feria/backend.mjs';
import { servidor } from '../../feria/piloto.mjs';
import { nuevaClave } from '../accesos.mjs';
import { abrirBase } from '../db.mjs';

test('Feria · billetera sin cuenta y registro posterior en el mismo celular', async (t) => {
  const db = await abrirBase({ memoria: true });
  const usuarios = accesos();
  let ahora = Date.parse('2026-12-05T12:00:00Z');
  const app = servidor(db, '', { reloj: () => new Date(ahora) });
  t.after(async () => {
    await new Promise((resolve) => app.close(resolve));
    await db.close();
  });
  await instalar(db, usuarios);
  await new Promise((resolve) => app.listen(0, '127.0.0.1', resolve));
  const origen = 'http://127.0.0.1:' + app.address().port + '/api/';

  // Cada dispositivo solo presenta las cookies devueltas a su navegador.
  function navegador() {
    const cookies = new Map();
    async function api(ruta, datos, codigo = 200) {
      const res = await fetch(origen + ruta, {
        headers: {
          'Content-Type': 'application/json',
          cookie: [...cookies].map(([k, v]) => k + '=' + v).join('; '),
        },
        ...(datos ? { method: 'POST', body: JSON.stringify(datos) } : {}),
      });
      const data = await res.json();
      assert.equal(res.status, codigo, [ruta, datos?.kind, data.error].filter(Boolean).join(' '));
      const setCookies = res.headers.getSetCookie();
      for (const linea of setCookies) {
        const [nombre, valor] = linea.split(';')[0].split('=');
        if (!valor || /Max-Age=0\b/i.test(linea)) cookies.delete(nombre);
        else cookies.set(nombre, valor);
      }
      return { data, setCookies };
    }
    return {
      api,
      cookies,
      estado: async () => (await api('feria')).data,
      operar: (datos, codigo) => api('feria', { ed: 1, ...datos }, codigo),
      entrar: (id) => api('ingresar', { clave: usuarios.find((u) => u.id === id).clave }),
    };
  }

  const visita = navegador(),
    otra = navegador(),
    primera = navegador(),
    segunda = navegador();
  const registro = { email: 'luz@example.test', password: nuevaClave() };
  const inicio = await visita.api('feria/invitado', {});
  assert.equal(inicio.data.ok, true);
  const cookie = inicio.setCookies.find((linea) => linea.startsWith('tc_feria_inv='));
  assert.match(cookie, /HttpOnly/i);
  assert.ok(Number(/Max-Age=(\d+)/i.exec(cookie)?.[1]) > 86400);
  const vacia = await visita.estado();
  assert.equal(vacia.guest, true);
  assert.equal(vacia.role, 'Visitante');
  assert.ok(!vacia.dni);
  assert.equal(vacia.credit, 0);
  await otra.api('feria/invitado', {});
  assert.notEqual(visita.cookies.get('tc_feria_inv'), otra.cookies.get('tc_feria_inv'));
  await primera.entrar('p01c');
  await primera.api('feria/registrar', registro, 403);
  assert.equal((await primera.estado()).role, 'Caja');
  await visita.operar({ kind: 'close' }, 403);
  await visita.operar({ kind: 'join', i: 0 });
  const id = (await primera.estado()).queue[0].id;
  const compra = { kind: 'request', id, i: 0, price: 1200000, n: 0, earn: true };
  await visita.operar(compra, 403);
  await primera.operar(compra);
  const aprobar = { kind: 'approve', id, i: 0 };
  await otra.operar(aprobar, 403);
  assert.equal((await visita.estado()).credit, 0);
  await visita.operar(aprobar);
  assert.equal((await visita.estado()).credit, 60000);
  const titular = (await db.query('SELECT cliente_id FROM piloto.compras WHERE numero=$1', [id])).rows[0]
    .cliente_id;
  assert.equal((await db.query('SELECT dni FROM piloto.cuentas WHERE id=$1', [titular])).rows[0].dni, null);

  // El segundo QR usa el mismo saldo aunque hayan pasado más de 24 horas.
  ahora += 25 * 3600000;
  const renovada = await visita.api('feria/invitado', {});
  assert.ok(renovada.setCookies.some((s) => s.startsWith('tc_feria_inv=') && /Max-Age=34560000\b/i.test(s)));
  assert.equal((await visita.estado()).credit, 60000);
  await segunda.entrar('p02c');
  await visita.operar({ kind: 'join', i: 1, n: 1 });
  const turno = (await segunda.estado()).queue[0];
  assert.equal(turno.available, 1);
  assert.equal(turno.n, 1);
  const cambiar = { kind: 'select', i: 1, id: turno.id, n: 0, previous: 1 };
  await otra.operar(cambiar, 403);
  await visita.operar(cambiar);
  assert.equal((await segunda.estado()).queue[0].n, 0);
  await visita.operar({ ...cambiar, n: 1, previous: 0 });
  assert.equal((await visita.estado()).credit, 60000);
  await segunda.operar({ kind: 'request', i: 1, id: turno.id, price: 600000, n: 1, earn: true });
  await visita.operar({ kind: 'approve', i: 1, id: turno.id });
  const antes = await visita.estado();
  assert.equal(antes.credit, 37500);
  assert.equal(antes.history.length, 2);
  assert.deepEqual((await otra.estado()).history, []);

  // Sin cookies, el QR público por sí solo no recupera una billetera ajena.
  const sinCookies = navegador();
  await sinCookies.api('feria', null, 401);
  await sinCookies.api('feria/invitado', {});
  assert.equal((await sinCookies.estado()).credit, 0);
  assert.deepEqual((await sinCookies.estado()).history, []);
  await visita.api('feria/registrar', { ...registro, billetera: (await otra.estado()).billetera }, 409);
  await visita.api('feria/registrar', { ...registro, billetera: antes.billetera, password: 'corta' }, 400);
  const existente = navegador();
  await existente.api('feria/registrar', { email: 'otra@example.test', password: nuevaClave() });
  await visita.api(
    'feria/registrar',
    { ...registro, billetera: antes.billetera, email: 'OTRA@example.test' },
    409,
  );
  assert.equal((await visita.estado()).guest, true);
  assert.equal((await visita.estado()).credit, antes.credit);
  const anterior = navegador();
  anterior.cookies.set('tc_feria_inv', visita.cookies.get('tc_feria_inv'));
  const alta = await visita.api('feria/registrar', { ...registro, billetera: antes.billetera });
  assert.ok(alta.setCookies.some((s) => s.startsWith('tc_feria_inv=') && /Max-Age=0\b/i.test(s)));
  assert.ok(visita.cookies.get('tc_feria'));
  assert.ok(!visita.cookies.has('tc_feria_inv'));
  await anterior.api('feria', null, 401);
  await anterior.api(
    'feria/registrar',
    { ...registro, email: 'vencido@example.test', billetera: antes.billetera },
    409,
  );
  const cuenta = (
    await db.query('SELECT cuenta_id FROM piloto.feria_cuentas WHERE email=$1', [registro.email])
  ).rows[0];
  assert.equal(cuenta.cuenta_id, titular);
  const otroCelular = navegador();
  await otroCelular.api('feria/ingresar', { ...registro, password: nuevaClave() }, 401);
  await otroCelular.api('feria/ingresar', { ...registro, email: 'LUZ@EXAMPLE.TEST' });
  for (const celular of [visita, otroCelular]) {
    const despues = await celular.estado();
    assert.ok(!despues.guest);
    assert.equal(despues.name, 'Visitante');
    assert.equal(despues.acceso, 'correo');
    assert.equal(despues.billetera, antes.billetera);
    assert.equal(despues.credit, antes.credit);
    assert.deepEqual(despues.history, antes.history);
  }

  // La sesión registrada conserva su duración independiente. Una cookie de
  // invitado que haya caducado en el servidor no permite recuperar el saldo.
  ahora += 401 * 86400000;
  await otroCelular.api('feria', null, 401);
  await otra.api('feria', null, 401);
  await otra.api('feria/invitado', {});
  assert.equal((await otra.estado()).credit, 0);
});
