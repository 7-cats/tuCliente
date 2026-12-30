// Prueba de integración y carga. El destino HTTP siempre es un servidor nuevo de este proceso.
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { setTimeout as pausa } from 'node:timers/promises';
import { parseArgs } from 'node:util';
import pg from 'pg';
import { accesos, instalar } from '../feria/backend.mjs';
import { servidor } from '../feria/piloto.mjs';
import { abrirBase } from '../server/db.mjs';

const { values: opciones } = parseArgs({
  options: {
    postgres: { type: 'boolean' },
    visitantes: { type: 'string', default: '45' },
    segundos: { type: 'string', default: '0' },
    'pausa-ms': { type: 'string', default: '1000' },
    'p95-ms': { type: 'string', default: '0' },
  },
});
function entero(nombre, min, max) {
  const n = Number(opciones[nombre]);
  assert.ok(Number.isInteger(n) && n >= min && n <= max, '--' + nombre + ' fuera de rango');
  return n;
}
const puestos = 15;
const visitantes = entero('visitantes', puestos, 300);
assert.equal(visitantes % puestos, 0, 'Usá un múltiplo de 15 visitantes.');
const segundos = entero('segundos', 0, 3600);
const pausaMs = entero('pausa-ms', 0, 30000);
const tope = entero('p95-ms', 0, 9000);

async function baseAislada() {
  if (!opciones.postgres) return abrirBase({ url: '', memoria: true });
  const config = process.env.FERIA_TEST_DATABASE_URL;
  assert.ok(URL.canParse(config), 'Falta FERIA_TEST_DATABASE_URL o su formato es inválido.');
  const url = new URL(config);
  assert.ok(
    ['postgres:', 'postgresql:'].includes(url.protocol) &&
      ['localhost', '127.0.0.1', '[::1]', 'db-test', 'pg-test'].includes(url.hostname) &&
      url.username &&
      url.password &&
      !url.search &&
      !url.hash &&
      /^\/feria_test_[a-z0-9_]{1,52}$/.test(url.pathname),
    'Usá una conexión local de prueba con credenciales, sin parámetros y con base feria_test_*.',
  );
  // Antes de que abrirBase instale el esquema, comprobar el destino real en modo de solo lectura.
  const cliente = new pg.Client({ connectionString: url.href, connectionTimeoutMillis: 5000 });
  await cliente.connect();
  try {
    const {
      rows: [destino],
    } = await cliente.query(
      "SELECT current_database() AS nombre, to_regnamespace('piloto') IS NULL AND NOT EXISTS " +
        "(SELECT 1 FROM pg_catalog.pg_tables WHERE schemaname NOT IN ('pg_catalog','information_schema')) AS vacia",
    );
    assert.ok(
      destino.nombre === url.pathname.slice(1) && destino.vacia,
      'Se requiere una base de prueba vacía.',
    );
  } finally {
    await cliente.end();
  }
  return abrirBase({ url: url.href });
}

const tiempos = new Map();
let errores = 0;
function resumen(ms) {
  const orden = [...ms].sort((a, b) => a - b);
  const percentil = (n) => Math.ceil(orden[Math.ceil(n * orden.length) - 1]);
  return {
    cantidad: orden.length,
    p50_ms: percentil(0.5),
    p95_ms: percentil(0.95),
    p99_ms: percentil(0.99),
    max_ms: percentil(1),
  };
}
function dispositivo(origen) {
  let cookie = '',
    activas = 0;
  async function pedir(ruta, datos, tipo) {
    const t = performance.now();
    activas++;
    try {
      const r = await fetch(origen + ruta, {
        method: datos ? 'POST' : 'GET',
        headers: { 'Content-Type': 'application/json', cookie },
        body: datos ? JSON.stringify(datos) : undefined,
        redirect: 'error',
        signal: AbortSignal.timeout(9000),
      });
      if (!r.ok) throw Error(tipo + ' devolvió HTTP ' + r.status);
      const respuesta = await r.json();
      if (r.headers.has('set-cookie')) cookie = r.headers.get('set-cookie').split(';')[0];
      return respuesta;
    } catch (error) {
      errores++;
      throw error;
    } finally {
      activas--;
      if (!tiempos.has(tipo)) tiempos.set(tipo, []);
      tiempos.get(tipo).push(performance.now() - t);
    }
  }
  return {
    entrar: (clave) => pedir('ingresar', { clave }, 'ingreso'),
    visitar: () => pedir('feria/invitado', {}, 'invitado'),
    operar: (kind, datos = {}) => pedir('feria', { kind, ed: 1, ...datos }, kind),
    estado: () => pedir('feria', undefined, 'consulta'),
    sondear: () => (activas ? null : pedir('feria', undefined, 'sondeo')),
  };
}

// Cada pantalla tiene su temporizador. No se superponen dos sondeos del mismo dispositivo.
function iniciarSondeo(clientes, organizacion) {
  let problema;
  const activos = new Set();
  const timers = [...clientes, organizacion].map((cliente) =>
    setInterval(
      () => {
        if (problema) return;
        const tarea = cliente.sondear();
        if (!tarea) return;
        activos.add(tarea);
        tarea
          .catch((e) => {
            problema = e;
          })
          .finally(() => activos.delete(tarea));
      },
      cliente === organizacion ? 4500 : 1800,
    ),
  );
  return {
    verificar() {
      if (problema) throw problema;
    },
    async detener() {
      timers.forEach(clearInterval);
      await Promise.allSettled(activos);
    },
  };
}

// Esperar incluso a los clientes en tránsito antes de cerrar conexiones si falla una solicitud.
async function juntos(tareas) {
  const resultados = await Promise.allSettled(tareas);
  const fallo = resultados.find((r) => r.status === 'rejected');
  if (fallo) throw fallo.reason;
}

async function operar(visita, caja, i, canje) {
  const n = canje ? 1 : 0,
    price = canje ? 600000 : 1200000;
  await visita.operar('join', { i, n });
  const fila = (await caja.estado()).queue;
  assert.equal(fila.length, 1);
  const { id } = fila[0];
  assert.equal(fila[0].i, i);
  assert.equal(fila[0].stage, 'wait');
  assert.equal(fila[0].n, n);
  if (canje) assert.ok(fila[0].available >= 1);
  await pausa(pausaMs / 2);
  await caja.operar('request', { i, id, n, price });
  const pendiente = (await visita.estado()).queue[0];
  assert.equal(pendiente.id, id);
  assert.equal(pendiente.stage, 'approve');
  assert.equal(pendiente.paid, price - n * 50000);
  await pausa(pausaMs / 2);
  await visita.operar('approve', { i, id });
  const recibo = (await caja.estado()).receipts[0];
  assert.equal(recibo.id, id);
  assert.equal(recibo.status, 'ok');
}

async function cotejar(db, personas, organizacion, rondas) {
  // Importes esperados en centavos calculados independientemente del motor del piloto.
  const pares = rondas * personas.length;
  await juntos(
    personas.map(async (v) => {
      const s = await v.estado();
      assert.equal(s.credit, 37500 * rondas);
      assert.equal(s.history.length, 2 * rondas);
      assert.equal(s.queue.length, 0);
    }),
  );
  await organizacion.operar('close');
  const { summary: s, closed, pending } = await organizacion.estado();
  assert.ok(closed && pending === 0);
  assert.equal(s.people, personas.length);
  assert.equal(s.cross, personas.length);
  assert.equal(s.count, 2 * pares);
  assert.equal(s.paid, 1750000 * pares);
  assert.equal(s.aporte, 87500 * pares);
  assert.equal(s.used, 50000 * pares);
  assert.equal(s.credito, 87500 * pares);
  assert.equal(s.fee, 0);
  assert.equal(s.rows.length, puestos);
  for (const fila of s.rows) {
    assert.equal(fila.visits, (2 * pares) / puestos);
    assert.equal(fila.neto, (37500 * pares) / puestos);
  }
  const {
    rows: [libro],
  } = await db.query('SELECT count(*) AS n, sum(credito) AS saldo FROM piloto.movimientos_billetera');
  assert.equal(Number(libro.n), 3 * pares);
  assert.equal(Number(libro.saldo), s.aporte - s.used - s.fee);
  return {
    rondas,
    operaciones: s.count,
    canjes: pares,
    saldo_centavos: Number(libro.saldo),
    comision_centavos: s.fee,
  };
}

async function ejecutar(db, origen, cuentas) {
  const organizacion = dispositivo(origen);
  const cajeros = cuentas.filter((a) => a.rol === 'Caja');
  assert.equal(cajeros.length, puestos);
  const cajas = cajeros.map(() => dispositivo(origen));
  const personas = Array.from({ length: visitantes }, () => dispositivo(origen));
  await juntos([
    organizacion.entrar(cuentas.find((a) => a.id === 'superadmin').clave),
    ...cajas.map((c, i) => c.entrar(cajeros[i].clave)),
    ...personas.map((v) => v.visitar()),
  ]);
  // Evitar que el cupo del plan Inicial limite el ensayo de varias rondas.
  const { monthly } = await organizacion.estado();
  for (const { i, plan: previous } of monthly.rows)
    await organizacion.operar('plan', { i, previous, plan: 'red', period: monthly.period });
  const sondeo = iniciarSondeo([...personas, ...cajas], organizacion);
  const inicio = performance.now();
  let rondas = 0;
  try {
    do {
      for (const canje of [false, true]) {
        for (let j = 0; j < visitantes; j += puestos) {
          sondeo.verificar();
          await juntos(
            personas.slice(j, j + puestos).map((v, k) => {
              const i = (k + rondas + Number(canje)) % puestos;
              return operar(v, cajas[i], i, canje);
            }),
          );
        }
      }
      rondas++;
    } while (performance.now() - inicio < segundos * 1000);
  } finally {
    await sondeo.detener();
  }
  sondeo.verificar();
  return cotejar(db, personas, organizacion, rondas);
}

async function main() {
  const db = await baseAislada();
  const app = servidor(db, '');
  try {
    const cuentas = accesos();
    await instalar(db, cuentas);
    app.listen(0, '127.0.0.1');
    await once(app, 'listening');
    const origen = 'http://127.0.0.1:' + app.address().port + '/api/';
    const inicio = performance.now();
    let cierre;
    try {
      cierre = await ejecutar(db, origen, cuentas);
    } finally {
      const duracion = (performance.now() - inicio) / 1000;
      const total = resumen([...tiempos.values()].flat());
      console.log(
        JSON.stringify(
          {
            motor: opciones.postgres ? 'PostgreSQL' : 'PGlite',
            puestos,
            visitantes,
            errores,
            segundos: +duracion.toFixed(2),
            solicitudes_s: +(total.cantidad / duracion).toFixed(2),
            total,
            por_tipo: Object.fromEntries([...tiempos].map(([k, v]) => [k, resumen(v)])),
            cierre,
            verificado: !!cierre,
          },
          null,
          2,
        ),
      );
      if (cierre && tope)
        assert.ok(total.p95_ms <= tope, 'La latencia p95 superó el umbral de ' + tope + ' ms.');
    }
  } finally {
    if (app.listening) await new Promise((resolve) => app.close(resolve));
    await db.close();
  }
}

main().catch((e) => {
  const mensaje =
    opciones.postgres && !(e instanceof assert.AssertionError)
      ? 'Falló la prueba PostgreSQL. Revisá la conexión y el servidor de prueba.'
      : e.message;
  console.error(mensaje);
  process.exitCode = 1;
});
