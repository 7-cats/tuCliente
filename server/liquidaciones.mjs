import { ErrorApi, exigir } from './error-api.mjs';

export const esquemaLiquidaciones = [
  `CREATE TABLE IF NOT EXISTS piloto.devoluciones (
    canje_id text PRIMARY KEY REFERENCES piloto.canjes(id), cajero_id text NOT NULL REFERENCES piloto.cuentas(id),
    devuelto timestamptz NOT NULL
  )`,
  `CREATE OR REPLACE VIEW piloto.movimientos_billetera AS
    SELECT id::text, cliente_id, local_id, tipo, punto, numero, pagado, credito, acreditado, NULL::text AS beneficio FROM piloto.compras
    UNION ALL SELECT id, cliente_id, local_id, tipo, punto, numero, 0::bigint, -importe, resuelto, titulo FROM piloto.canjes WHERE estado='confirmado'
    UNION ALL SELECT 'devolucion-' || c.id, c.cliente_id, c.local_id, c.tipo, c.punto, c.numero, 0::bigint, c.importe, d.devuelto,
      'Devolución · ' || c.titulo FROM piloto.devoluciones d JOIN piloto.canjes c ON c.id=d.canje_id`,
  `CREATE TABLE IF NOT EXISTS piloto.cierres (
    periodo text PRIMARY KEY, emitido timestamptz NOT NULL, admin_id text NOT NULL REFERENCES piloto.cuentas(id)
  )`,
  `CREATE TABLE IF NOT EXISTS piloto.extractos (
    periodo text NOT NULL REFERENCES piloto.cierres(periodo), local_id text NOT NULL REFERENCES piloto.locales(id),
    extracto jsonb NOT NULL, PRIMARY KEY(periodo, local_id)
  )`,
  `CREATE TABLE IF NOT EXISTS piloto.transferencias (
    periodo text NOT NULL, local_id text NOT NULL, referencia text UNIQUE NOT NULL,
    neto bigint NOT NULL CHECK (neto<>0), registrado timestamptz NOT NULL, admin_id text NOT NULL REFERENCES piloto.cuentas(id),
    PRIMARY KEY(periodo,local_id), FOREIGN KEY(periodo,local_id) REFERENCES piloto.extractos(periodo,local_id)
  )`,
  'CREATE INDEX IF NOT EXISTS devuelto_fecha ON piloto.devoluciones(devuelto)',
  "CREATE INDEX IF NOT EXISTS canjes_fecha ON piloto.canjes(resuelto) WHERE estado='confirmado'",
  'CREATE INDEX IF NOT EXISTS compras_fecha ON piloto.compras(acreditado)',
];

const zona = 'America/Argentina/Buenos_Aires';
const mesArgentino = new Intl.DateTimeFormat('sv-SE', { timeZone: zona, year: 'numeric', month: '2-digit' });
const claveMes = periodo => Number(periodo.replace('-', ''));

// Los movimientos de un mes pueden coexistir. El cierre espera a todos antes de tomar su foto.
export async function asegurarPeriodoAbierto(tx, ahora) {
  const periodo = mesArgentino.format(ahora);
  await tx.query('SELECT pg_advisory_xact_lock_shared(21743,$1)', [claveMes(periodo)]);
  const cerrado = await tx.query('SELECT 1 FROM piloto.cierres WHERE periodo=$1', [periodo]);
  exigir(!cerrado.rows.length, 409, 'El mes ya cerró. Volvé a intentar para registrar el movimiento en el período actual.');
}

function ticket(fila) {
  return fila.tipo + ' ' + String(fila.punto).padStart(5, '0') + '-' + String(fila.numero).padStart(8, '0');
}

const canjesLocal = `SELECT c.id, c.tipo, c.punto, c.numero, c.titulo, c.resuelto, c.importe, c.sellos,
    a.nombre AS cliente, d.devuelto
  FROM piloto.canjes c JOIN piloto.cuentas a ON a.id=c.cliente_id
  LEFT JOIN piloto.devoluciones d ON d.canje_id=c.id
  WHERE c.local_id=$1 AND c.punto=$2 AND c.estado='confirmado'`;

function presentarCanje(fila) {
  return { id: fila.id, ticket: ticket(fila), titulo: fila.titulo, cliente: fila.cliente, fecha: fila.resuelto,
    sellos: fila.sellos, importe: Number(fila.importe), devuelto: fila.devuelto };
}

async function buscarDevoluciones(db, actor, datos) {
  exigir(['Ticket', 'Factura A', 'Factura B', 'Factura C'].includes(datos.tipo)
    && typeof datos.numero === 'string' && /^[0-9]{1,8}$/.test(datos.numero) && Number(datos.numero) > 0,
  400, 'Revisá el tipo y número del comprobante.');
  const resultado = await db.query(canjesLocal + ' AND c.tipo=$3 AND c.numero=$4 ORDER BY c.resuelto DESC,c.id',
    [actor.local_id, actor.punto, datos.tipo, Number(datos.numero)]);
  exigir(resultado.rows.length, 404, 'No encontramos canjes confirmados para ese comprobante en este punto de venta.');
  return resultado.rows.map(presentarCanje);
}

async function devolver(tx, actor, datos, ahora) {
  exigir(typeof datos.id === 'string' && datos.id.length > 0, 400, 'Elegí el canje que querés devolver.');
  const caja = await tx.query(`SELECT a.id FROM piloto.locales l JOIN piloto.cuentas a ON a.local_id=l.id
    WHERE l.id=$1 AND l.activo AND a.id=$2 AND a.habilitada FOR SHARE OF l,a`, [actor.local_id, actor.id]);
  exigir(caja.rows.length, 403, 'La caja no está habilitada para hacer una devolución.');
  const fila = (await tx.query(canjesLocal + ' AND c.id=$3', [actor.local_id, actor.punto, datos.id])).rows[0];
  exigir(fila, 404, 'No encontramos ese canje en este punto de venta.');
  if (!fila.devuelto) {
    await asegurarPeriodoAbierto(tx, ahora);
    await tx.query(`INSERT INTO piloto.devoluciones(canje_id,cajero_id,devuelto) VALUES($1,$2,$3)
      ON CONFLICT(canje_id) DO NOTHING`, [fila.id, actor.id, ahora.toISOString()]);
    fila.devuelto = (await tx.query('SELECT devuelto FROM piloto.devoluciones WHERE canje_id=$1', [fila.id])).rows[0].devuelto;
  }
  return presentarCanje(fila);
}

async function calcularExtractos(tx, periodo, localId) {
  const resultado = await tx.query(`WITH fechas AS (
      SELECT $1::date::timestamp AT TIME ZONE '${zona}' AS desde,
        ($1::date + interval '1 month') AT TIME ZONE '${zona}' AS hasta
    ), movimientos AS (
      SELECT c.local_id, c.acreditado AS fecha, 'Aporte' AS concepto, c.id::text AS operacion,
        c.tipo, c.punto, c.numero, c.aporte AS importe, c.comision, c.pagado
        FROM piloto.compras c, fechas WHERE c.acreditado >= desde AND c.acreditado < hasta
      UNION ALL
      SELECT c.local_id, c.resuelto, 'Canje', c.id, c.tipo, c.punto, c.numero, c.importe, 0, 0
        FROM piloto.canjes c, fechas WHERE c.estado='confirmado' AND c.resuelto >= desde AND c.resuelto < hasta
      UNION ALL
      SELECT c.local_id, d.devuelto, 'Devolución', c.id, c.tipo, c.punto, c.numero, c.importe, 0, 0
        FROM piloto.devoluciones d JOIN piloto.canjes c ON c.id=d.canje_id, fechas WHERE d.devuelto >= desde AND d.devuelto < hasta
    ) SELECT l.id, l.nombre, m.* FROM piloto.locales l LEFT JOIN movimientos m ON m.local_id=l.id
      WHERE ($2::text IS NULL OR l.id=$2) ORDER BY l.nombre, l.id, m.fecha DESC, m.concepto, m.operacion`,
    [periodo + '-01', localId]);
  const locales = new Map();
  for (const fila of resultado.rows) {
    if (!locales.has(fila.id)) {
      locales.set(fila.id, { id: fila.id, nombre: fila.nombre, aportes: 0, canjes: 0, devoluciones: 0,
        comision: 0, neto: 0, movimientos: [] });
    }
    if (!fila.concepto) continue;
    const local = locales.get(fila.id);
    const importe = Number(fila.importe);
    if (fila.concepto === 'Aporte') local.aportes += importe;
    if (fila.concepto === 'Canje') local.canjes += importe;
    if (fila.concepto === 'Devolución') local.devoluciones += importe;
    local.comision += Number(fila.comision);
    local.neto = local.aportes + local.devoluciones - local.canjes;
    local.movimientos.push({ id: fila.operacion, fecha: fila.fecha, concepto: fila.concepto,
      ticket: ticket(fila), importe, comision: Number(fila.comision), pagado: Number(fila.pagado) });
  }
  return [...locales.values()];
}

async function cerrar(tx, periodo, actor, ahora) {
  exigir(periodo < mesArgentino.format(ahora), 409, 'Podés emitir el cierre cuando termine el mes en Argentina.');
  await tx.query('SELECT pg_advisory_xact_lock(21743,$1)', [claveMes(periodo)]);
  const creado = await tx.query(`INSERT INTO piloto.cierres(periodo,emitido,admin_id) VALUES($1,$2,$3)
    ON CONFLICT DO NOTHING RETURNING periodo`, [periodo, ahora.toISOString(), actor.id]);
  if (!creado.rows.length) return;
  const locales = await calcularExtractos(tx, periodo, null);
  exigir(locales.some(l => l.movimientos.length), 409, 'Este mes no tiene movimientos para cerrar.');
  await tx.query(`INSERT INTO piloto.extractos(periodo,local_id,extracto)
    SELECT $1, e->>'id', e FROM jsonb_array_elements($2::jsonb) e`, [periodo, JSON.stringify(locales)]);
}

async function conciliar(tx, periodo, actor, datos, ahora) {
  const { localId, neto } = datos;
  const referencia = typeof datos.referencia === 'string' ? datos.referencia.trim() : '';
  exigir(typeof localId === 'string' && referencia && referencia.length <= 100 && Number.isSafeInteger(neto) && neto !== 0,
    400, 'Revisá el comercio, el saldo y la referencia de transferencia.');
  const extracto = (await tx.query('SELECT extracto FROM piloto.extractos WHERE periodo=$1 AND local_id=$2',
    [periodo, localId])).rows[0]?.extracto;
  exigir(extracto && extracto.neto === neto, 409, 'El importe debe coincidir con el saldo del cierre emitido.');
  const nuevo = await tx.query(`INSERT INTO piloto.transferencias(periodo,local_id,referencia,neto,registrado,admin_id)
    VALUES ($1,$2,$3,$4,$5,$6) ON CONFLICT DO NOTHING RETURNING referencia`,
    [periodo, localId, referencia, neto, ahora.toISOString(), actor.id]);
  if (nuevo.rows.length) return;
  const previa = (await tx.query('SELECT referencia FROM piloto.transferencias WHERE periodo=$1 AND local_id=$2', [periodo, localId])).rows[0];
  exigir(previa?.referencia === referencia, 409, previa
    ? 'Este comercio ya tiene una transferencia registrada para el mes. Actualizá el extracto.'
    : 'La referencia ya corresponde a otra transferencia.');
}

// La cobertura es acumulada. Las billeteras incluyen los meses aún sin cerrar
// y el efectivo solo incluye transferencias simuladas ya conciliadas.
async function coberturaRed(tx) {
  const { rows } = await tx.query(`WITH saldos AS (
      SELECT (e.extracto->>'neto')::bigint AS neto, (e.extracto->>'comision')::bigint AS comision,
        t.referencia IS NOT NULL AS conciliado
      FROM piloto.extractos e LEFT JOIN piloto.transferencias t USING(periodo,local_id)
    ) SELECT (SELECT sum(credito) FROM piloto.movimientos_billetera) AS billeteras,
      sum(neto - comision) FILTER (WHERE conciliado OR neto=0) AS fondos,
      sum(-neto) FILTER (WHERE NOT conciliado AND neto<0) AS pagos,
      sum(neto) FILTER (WHERE NOT conciliado AND neto>0) AS cobros
    FROM saldos`);
  const { billeteras, fondos, pagos, cobros } = rows[0];
  return { billeteras: Number(billeteras), fondos: Number(fondos), pagos: Number(pagos), cobros: Number(cobros) };
}

async function leerMes(tx, periodo, actor, ahora) {
  const localId = actor.admin ? null : actor.local_id;
  const cierre = (await tx.query('SELECT emitido FROM piloto.cierres WHERE periodo=$1', [periodo])).rows[0];
  let locales;
  if (cierre) {
    const filas = await tx.query(`SELECT e.extracto, t.referencia, t.registrado
      FROM piloto.extractos e LEFT JOIN piloto.transferencias t USING(periodo,local_id)
      WHERE e.periodo=$1 AND ($2::text IS NULL OR e.local_id=$2) ORDER BY e.extracto->>'nombre', e.local_id`, [periodo, localId]);
    locales = filas.rows.map(({ extracto, referencia, registrado }) => ({ ...extracto, referencia, registrado }));
  } else {
    locales = await calcularExtractos(tx, periodo, localId);
  }
  const totales = { aportes: 0, canjes: 0, devoluciones: 0, comision: 0, aCobrar: 0, aPagar: 0,
    cobrados: 0, pagados: 0, comisionConciliada: 0, fondosTerceros: 0, movimientoBilleteras: 0 };
  for (const l of locales) {
    totales.aportes += l.aportes;
    totales.canjes += l.canjes;
    totales.devoluciones += l.devoluciones;
    totales.comision += l.comision;
    if (l.referencia || (cierre && !l.neto)) {
      totales.cobrados += Math.max(l.neto, 0);
      totales.pagados += Math.max(-l.neto, 0);
      totales.comisionConciliada += l.comision;
    } else {
      totales.aCobrar += Math.max(l.neto, 0);
      totales.aPagar += Math.max(-l.neto, 0);
    }
  }
  totales.fondosTerceros = totales.cobrados - totales.pagados - totales.comisionConciliada;
  totales.movimientoBilleteras = totales.aportes - totales.comision - totales.canjes + totales.devoluciones;
  const cobertura = actor.admin ? await coberturaRed(tx) : undefined;
  return { periodo, actual: mesArgentino.format(ahora), emitido: cierre?.emitido ?? null, locales, totales, cobertura };
}

export async function atenderLiquidaciones({ db, actor, ruta, metodo, datos, ahora }) {
  if (ruta === '/api/liquidaciones/devoluciones') {
    exigir(actor.local_id, 403, 'Para devolver sellos ingresá desde el local.');
    if (metodo === 'GET') return buscarDevoluciones(db, actor, datos);
    if (metodo === 'POST') return db.transaction(tx => devolver(tx, actor, datos, ahora));
    throw new ErrorApi(405, 'Método no admitido.');
  }
  const lectura = ruta === '/api/liquidaciones' && metodo === 'GET';
  exigir(actor.admin || (lectura && actor.local_id && actor.gestiona_promociones), 403,
    'Ingresá con una cuenta de administración o de responsable del comercio.');
  const actual = mesArgentino.format(ahora);
  const periodo = lectura && datos.periodo === undefined ? actual : datos.periodo;
  exigir(typeof periodo === 'string' && /^[1-9]\d{3}-(0[1-9]|1[0-2])$/.test(periodo) && periodo <= actual,
    400, 'Elegí un mes válido hasta el actual.');
  return db.transaction(async tx => {
    if (lectura) await tx.query('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ, READ ONLY');
    else if (metodo === 'POST' && ruta === '/api/liquidaciones/cerrar') await cerrar(tx, periodo, actor, ahora);
    else if (metodo === 'POST' && ruta === '/api/liquidaciones/conciliar') await conciliar(tx, periodo, actor, datos, ahora);
    else throw new ErrorApi(404, 'No encontramos esa operación de cierre.');
    return leerMes(tx, periodo, actor, ahora);
  });
}
