import assert from 'node:assert/strict';
import { once } from 'node:events';
import { request } from 'node:http';
import pg from 'pg';
import { abrirBase } from '../server/db.mjs';
import { instalar, accesos } from '../feria/backend.mjs';
import { servidor } from '../feria/piloto.mjs';

// El orquestador crea una base descartable nueva por ejecución. No tomar la
// cadena habitual del piloto ni limpiar bases existentes.
async function validarDestino() {
  const valor = process.env.FERIA_TEST_DATABASE_URL;
  if (!URL.canParse(valor)) throw Error('Falta una FERIA_TEST_DATABASE_URL válida.');
  const url = new URL(valor);
  if (
    !['postgres:', 'postgresql:'].includes(url.protocol) ||
    !['localhost', '127.0.0.1', 'db-test'].includes(url.hostname) ||
    !url.username ||
    !url.password ||
    !/^\/feria_test_[a-z0-9_]{1,52}$/.test(url.pathname) ||
    url.search ||
    url.hash
  ) {
    throw Error('Se requiere una base local feria_test_* vacía, sin parámetros de conexión adicionales.');
  }
  const client = new pg.Client({ connectionString: url.href, connectionTimeoutMillis: 10000 });
  try {
    await client.connect();
    const {
      rows: [estado],
    } = await client.query(`SELECT current_database() AS nombre,
      current_setting('server_version_num')::int / 10000 AS version,
      to_regnamespace('piloto') IS NULL AND NOT EXISTS (
        SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
        WHERE n.nspname NOT LIKE 'pg_%' AND n.nspname <> 'information_schema'
      ) AS vacia`);
    assert.equal(estado.nombre, url.pathname.slice(1), 'La base de prueba no coincide.');
    assert.equal(estado.version, 17, 'Se espera PostgreSQL 17.');
    assert.ok(estado.vacia, 'La base de prueba debe estar vacía. Prepará una nueva.');
  } finally {
    await client.end();
  }
  return url.href;
}

const url = await validarDestino();
const usuarios = accesos();
const host = 'feria.test';
let app, db, origen;

async function arrancar() {
  db = await abrirBase({ url });
  await instalar(db, usuarios);
  app = servidor(db, null, { host, secure: true });
  app.listen(0, '127.0.0.1');
  await once(app, 'listening');
  origen = 'http://127.0.0.1:' + app.address().port;
  const health = await fetch(origen + '/health/ready', { signal: AbortSignal.timeout(5000) });
  assert.equal(health.status, 200);
  assert.equal((await health.json()).ok, true);
}

async function parar() {
  if (app?.listening) await new Promise((resolve) => app.close(resolve));
  await db?.close();
  app = db = undefined;
}

// Las cookies se transmiten a mano únicamente en el servidor efímero de loopback.
function dispositivo() {
  let cookie = '';
  async function enviar(ruta, datos, esperados = [200]) {
    // Reproducir Host y Origin que envía el proxy tras terminar TLS.
    const r = await new Promise((resolve, reject) => {
      const req = request(
        origen + '/api/' + ruta,
        {
          headers: { 'content-type': 'application/json', origin: 'https://' + host, host, cookie },
          method: datos ? 'POST' : 'GET',
          signal: AbortSignal.timeout(15000),
        },
        resolve,
      );
      req.once('error', reject);
      req.end(datos ? JSON.stringify(datos) : undefined);
    });
    let body = '';
    r.setEncoding('utf8');
    for await (const chunk of r) body += chunk;
    const respuesta = JSON.parse(body);
    assert.ok(esperados.includes(r.statusCode), [ruta, datos?.kind, r.statusCode, respuesta.error].join(' '));
    for (const linea of r.headers['set-cookie'] ?? []) {
      assert.ok(/; Secure\b/i.test(linea) && /; HttpOnly\b/i.test(linea), 'Cookie sin protección');
      cookie = linea.split(';')[0];
    }
    return { estado: r.statusCode, datos: respuesta };
  }
  return {
    ingresar: (id) => enviar('ingresar', { clave: usuarios.find((a) => a.id === id).clave }),
    invitar: () => enviar('feria/invitado', {}),
    consultar: async (ruta = 'feria') => (await enviar(ruta)).datos,
    operar: async (accion, estados) => (await enviar('feria', { ed: 1, ...accion }, estados)).estado,
  };
}

try {
  await arrancar();
  const cliente = dispositivo(),
    a = dispositivo(),
    b = dispositivo(),
    org = dispositivo(),
    red = dispositivo();
  await Promise.all([
    cliente.invitar(),
    a.ingresar('p01c'),
    b.ingresar('p02c'),
    org.ingresar('organizacion'),
    red.ingresar('superadmin'),
  ]);

  async function venta(i, caja, price, n) {
    await cliente.operar({ kind: 'join', i, n: 0 });
    if (n) {
      const [{ id }] = (await cliente.consultar()).queue;
      await cliente.operar({ kind: 'select', i, id, previous: 0, n });
    }
    const { queue } = await caja.consultar();
    assert.equal(queue.length, 1);
    assert.equal(queue[0].n, n);
    const { id } = queue[0];
    await caja.operar({ kind: 'request', i, id, price, n });
    const aprobar = () => cliente.operar({ kind: 'approve', i, id }, [200, 409]);
    const resultados = await Promise.all([aprobar(), aprobar()]);
    assert.deepEqual(resultados.sort(), [200, 409], 'Cada turno debe acreditarse una sola vez.');
  }

  await venta(0, a, 1200000, 0);
  assert.equal((await cliente.consultar()).credit, 60000);
  await venta(1, b, 600000, 1);
  assert.equal((await cliente.consultar()).credit, 37500);
  await org.operar({ kind: 'close' });

  // El servidor y su pool se recrean sobre los datos existentes.
  await parar();
  await arrancar();
  const estado = await cliente.consultar();
  assert.equal(estado.guest, true);
  assert.equal(estado.credit, 37500);
  assert.equal(estado.history.length, 2);
  assert.equal(estado.closed, true);
  await cliente.operar({ kind: 'join', i: 0 }, [409]);
  await org.operar({ kind: 'next' });
  const nueva = await cliente.consultar();
  assert.equal(nueva.ed, 2);
  assert.equal(nueva.credit, 37500);
  assert.equal((await org.consultar()).monthly, undefined);
  const { summary, monthly } = await red.consultar('feria?ed=1');
  assert.equal(monthly.rows[0].due, 1000000);
  assert.equal(monthly.rows[1].due, 950000);
  assert.equal(monthly.rows[1].discount, 50000);
  assert.equal(monthly.rows[1].quota, 522500);
  assert.equal(monthly.rows[0].quota, 440000);
  assert.equal(summary.count, 2);
  assert.equal(summary.people, 1);
  assert.equal(summary.cross, 1);
  assert.equal(summary.rows[0].neto, 60000);
  assert.equal(summary.rows[1].neto, -22500);
  assert.equal(summary.fee, 0);
  const {
    rows: [libro],
  } = await db.query(
    'SELECT count(*)::int AS movimientos, sum(credito)::int AS saldo FROM piloto.movimientos_billetera',
  );
  assert.deepEqual(libro, { movimientos: 3, saldo: 37500 });
  console.log('PostgreSQL 17 OK · invitado, compra, canje cruzado, doble confirmación, cierre y reapertura.');
} finally {
  await parar();
}
