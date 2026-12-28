import { randomUUID } from 'node:crypto';
import { calcularCredito, SELLO_CENTAVOS } from '../shared/credito.mjs';
import { confirmarCanjeQr, oferta, ticket } from './canjes.mjs';
import { ErrorApi, exigir } from './error-api.mjs';

const dia = 24 * 60 * 60_000;
const cincoMinutos = 5 * 60_000;

export const esquemaQr = [
  `CREATE TABLE IF NOT EXISTS piloto.qr (
    id uuid PRIMARY KEY, token text UNIQUE NOT NULL,
    caja_id text NOT NULL REFERENCES piloto.cuentas(id), local_id text NOT NULL REFERENCES piloto.locales(id),
    operacion text NOT NULL CHECK (operacion IN ('compra', 'canje')),
    tipo text NOT NULL, punto integer NOT NULL, numero integer NOT NULL,
    creado timestamptz NOT NULL, vence timestamptz NOT NULL,
    titulo text NOT NULL, detalle text NOT NULL, importe bigint NOT NULL CHECK (importe > 0),
    emitido timestamptz, pagado bigint, sellos integer, total bigint, promo_id text, revision integer,
    estado text NOT NULL DEFAULT 'pendiente' CHECK (estado IN ('pendiente','cancelado','rechazado','confirmado')),
    cliente_id text REFERENCES piloto.cuentas(id), resuelto timestamptz,
    compra_id uuid UNIQUE REFERENCES piloto.compras(id), canje_id text UNIQUE REFERENCES piloto.canjes(id),
    CHECK (estado <> 'confirmado' OR (cliente_id IS NOT NULL AND
      ((operacion='compra' AND compra_id IS NOT NULL) OR (operacion='canje' AND canje_id IS NOT NULL))))
  )`,
  'CREATE INDEX IF NOT EXISTS qr_caja ON piloto.qr(caja_id,creado DESC)',
  "CREATE INDEX IF NOT EXISTS qr_pendientes ON piloto.qr(local_id,tipo,punto,numero,operacion) WHERE estado='pendiente'",
  "CREATE INDEX IF NOT EXISTS canjes_ticket ON piloto.canjes(local_id,tipo,punto,numero) WHERE estado='confirmado'",
];

// Si la caja completó la operación por DNI o código, la misma referencia de
// venta deja de estar disponible para el QR, incluso en otro dispositivo.
const consulta = `SELECT q.*, l.nombre AS local, cliente.nombre AS cliente,
  CASE WHEN q.estado <> 'pendiente' THEN q.estado
    WHEN q.vence < $1 OR (q.operacion='canje' AND q.vence=$1) THEN 'vencido'
    WHEN NOT l.activo OR NOT a.habilitada THEN 'inactivo'
    WHEN q.operacion='compra' AND EXISTS (SELECT 1 FROM piloto.compras c
      WHERE (c.local_id,c.tipo,c.punto,c.numero)=(q.local_id,q.tipo,q.punto,q.numero)) THEN 'usado'
    WHEN q.operacion='canje' AND EXISTS (SELECT 1 FROM piloto.canjes c WHERE c.estado='confirmado'
      AND (c.local_id,c.tipo,c.punto,c.numero)=(q.local_id,q.tipo,q.punto,q.numero)) THEN 'usado'
    WHEN q.promo_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM piloto.promociones p
      WHERE p.local_id=q.local_id AND p.id=q.promo_id AND p.activa AND p.revision=q.revision) THEN 'inactivo'
    ELSE 'pendiente' END AS situacion,
  EXISTS (SELECT 1 FROM piloto.devoluciones d WHERE d.canje_id=q.canje_id) AS devuelto
  FROM piloto.qr q JOIN piloto.locales l ON q.local_id=l.id JOIN piloto.cuentas a ON q.caja_id=a.id
  LEFT JOIN piloto.cuentas cliente ON q.cliente_id=cliente.id`;

function resumen(q) {
  return {
    id: q.id, localId: q.local_id, local: q.local, operacion: q.operacion,
    ticket: q.tipo + ' ' + String(q.punto).padStart(5, '0') + '-' + String(q.numero).padStart(8, '0'),
    importe: Number(q.importe), creado: q.creado, vence: q.vence, estado: q.situacion,
  };
}

function presentar(q, actor) {
  exigir(actor.local_id ? q.caja_id === actor.id : !q.cliente_id || q.cliente_id === actor.id,
    409, 'El código ya se utilizó.');
  return { ...resumen(q), titulo: q.titulo, detalle: q.detalle, sellos: q.sellos,
    devuelto: q.devuelto, emitido: q.emitido, pagado: q.pagado == null ? null : Number(q.pagado),
    total: q.total == null ? null : Number(q.total),
    ...(actor.local_id && { token: q.token, cliente: q.cliente }) };
}

export async function listarQrPendientes(db, ahora) {
  const { rows } = await db.query(`SELECT * FROM (${consulta} WHERE q.estado='pendiente' AND q.vence >= $1) activos
    WHERE situacion='pendiente' ORDER BY vence,id LIMIT 100`, [ahora.toISOString()]);
  return rows.map(resumen);
}

function datosCompra(datos) {
  const { pagado, emitido } = datos;
  exigir(typeof emitido === 'string' && Number.isFinite(Date.parse(emitido)) &&
    new Date(emitido).toISOString() === emitido.replace(/:(\d\d)Z$/, ':$1.000Z'), 400, 'Revisá la emisión del ticket.');
  let credito;
  try { credito = calcularCredito(pagado).credito; } catch (e) { throw new ErrorApi(400, e.message); }
  exigir(credito > 0, 400, 'El importe debe generar al menos un centavo de crédito.');
  return { titulo: 'Sumar crédito', detalle: '', pagado, emitido: new Date(emitido).toISOString(),
    importe: credito, vence: new Date(Date.parse(emitido) + dia) };
}

async function datosCanje(tx, actor, datos, total, ahora) {
  const { sellos, promoId, revision } = datos;
  exigir(Number.isInteger(sellos) && sellos > 0 && sellos <= 2147483647, 400, 'Revisá la cantidad de sellos.');
  exigir(promoId == null || (typeof promoId === 'string' && promoId.length > 0 && Number.isInteger(revision)),
    400, 'Revisá la promoción.');
  const importe = sellos * SELLO_CENTAVOS;
  exigir(promoId || importe <= total, 422, 'El descuento supera el total de la venta.');
  const { titulo, detalle } = await oferta(tx, actor.local_id, promoId, revision, sellos);
  return { titulo, detalle, sellos, importe, total, promoId, revision: promoId ? revision : null, vence: new Date(+ahora + cincoMinutos) };
}

async function leer(tx, token, ahora, bloquear = false) {
  const sql = consulta + ' WHERE q.token=$2' + (bloquear ? ' FOR UPDATE OF q' : '');
  return (await tx.query(sql, [ahora.toISOString(), token])).rows[0];
}

async function emitir(tx, actor, datos, reloj) {
  const { operacion, token } = datos;
  const suma = operacion === 'compra';
  exigir(suma || operacion === 'canje', 400, 'Elegí sumar o canjear.');
  const { tipo, numero, total } = ticket(datos, suma || datos.promoId);
  const clave = [actor.local_id, tipo, actor.punto, numero];
  const local = await tx.query(`SELECT l.id FROM piloto.locales l JOIN piloto.cuentas a ON a.local_id=l.id
    WHERE l.id=$1 AND l.activo AND a.id=$2 AND a.habilitada FOR NO KEY UPDATE OF l FOR SHARE OF a`, [actor.local_id, actor.id]);
  exigir(local.rows.length, 409, 'El comercio o la caja están deshabilitados.');
  const ahora = reloj();
  const compra = suma ? datosCompra(datos) : null;
  const anterior = await leer(tx, token, ahora);
  if (anterior) {
    const coincide = suma
      ? Number(anterior.pagado) === compra.pagado && new Date(anterior.emitido).toISOString() === compra.emitido
      : anterior.sellos === datos.sellos && anterior.promo_id === (datos.promoId ?? null)
        && anterior.revision === (datos.promoId ? datos.revision : null)
        && (anterior.total == null ? null : Number(anterior.total)) === total;
    exigir(anterior.caja_id === actor.id && anterior.operacion === operacion && anterior.tipo === tipo
      && anterior.numero === numero && anterior.punto === actor.punto && coincide, 409, 'Ese código corresponde a otra operación.');
    return presentar(anterior, actor);
  }
  const dato = compra || await datosCanje(tx, actor, datos, total, ahora);
  if (suma) {
    exigir(Date.parse(dato.emitido) <= +ahora && +dato.vence >= +ahora, 422, 'La emisión debe estar dentro de las últimas 24 horas.');
  }
  const previa = (await tx.query('SELECT pagado FROM piloto.compras WHERE local_id=$1 AND tipo=$2 AND punto=$3 AND numero=$4', clave)).rows[0];
  const descuentos = (await tx.query(`SELECT count(*) AS cantidad, min(total) AS total,
      coalesce(sum(importe) FILTER (WHERE promo_id IS NULL),0) AS usado FROM piloto.canjes
      WHERE estado='confirmado' AND local_id=$1 AND tipo=$2 AND punto=$3 AND numero=$4`, clave)).rows[0];
  if (suma) {
    exigir(!previa, 409, 'Este ticket ya fue acreditado.');
    exigir(descuentos.total === null || dato.pagado <= Number(descuentos.total) - Number(descuentos.usado),
      422, 'Excluí los sellos del importe pagado en dinero.');
  } else {
    exigir(!Number(descuentos.cantidad), 409, 'Este ticket ya tiene un canje confirmado.');
    exigir(!previa || dato.promoId || Number(previa.pagado) <= total - dato.importe,
      409, 'El descuento no coincide con el pago acreditado para ese ticket.');
  }
  const pendiente = await tx.query(`SELECT id FROM (${consulta} WHERE q.local_id=$2 AND q.tipo=$3 AND q.punto=$4
    AND q.numero=$5 AND q.operacion=$6 AND q.estado='pendiente') vigentes WHERE situacion='pendiente'`,
    [ahora.toISOString(), ...clave, operacion]);
  exigir(!pendiente.rows.length, 409, 'Ya hay un QR para esta operación. Revisá los códigos de la caja que lo emitió.');
  await tx.query(`INSERT INTO piloto.qr
    (id,token,caja_id,operacion,local_id,tipo,punto,numero,creado,vence,titulo,detalle,importe,emitido,pagado,sellos,total,promo_id,revision)
    VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19)`,
    [randomUUID(),token,actor.id,operacion,...clave,ahora.toISOString(),dato.vence.toISOString(),dato.titulo,dato.detalle,dato.importe,
      dato.emitido ?? null,dato.pagado ?? null,dato.sellos ?? null,dato.total ?? null,dato.promoId ?? null,dato.revision ?? null]);
  return presentar(await leer(tx, token, ahora), actor);
}

async function resolver(tx, { actor, datos, ruta, acreditar, reloj, ahora }) {
  const { token } = datos;
  const cancelar = ruta === '/api/qr/cancelar', rechazar = ruta === '/api/qr/rechazar';
  exigir(cancelar ? actor.local_id : !actor.local_id, 403, 'La acción corresponde a la otra parte.');
  await tx.query(`SELECT l.id FROM piloto.locales l JOIN piloto.qr q ON l.id=q.local_id
    WHERE q.token=$1 FOR NO KEY UPDATE OF l`, [token]);
  // El plazo del reclamo se mide cuando llega la solicitud. El período del
  // crédito se determina al acreditarlo, después de esperar los bloqueos.
  const q = await leer(tx, token, ahora, true);
  exigir(q && (!actor.local_id || q.caja_id === actor.id), 404, 'No encontramos este código.');
  exigir(!rechazar || q.operacion === 'canje', 400, 'Solo se puede rechazar un canje.');
  const destino = cancelar ? 'cancelado' : rechazar ? 'rechazado' : 'confirmado';
  if (q.estado === destino) return presentar(q, actor);
  exigir(q.situacion !== 'vencido', 410, 'El QR venció. Pedí otro en caja.');
  exigir(q.situacion === 'pendiente', 409, 'Esta operación ya no está disponible. Revisá el estado del ticket.');
  let compraId = null, canjeId = null;
  if (destino === 'confirmado') {
    if (q.operacion === 'compra') {
      const caja = { id: q.caja_id, local_id: q.local_id, punto: q.punto };
      const resultado = await acreditar(tx, caja, { clienteId: actor.id, tipo: q.tipo, numero: q.numero,
        pagado: Number(q.pagado), emitido: new Date(q.emitido).toISOString() }, reloj(), ahora);
      compraId = resultado.movimiento.id;
    } else {
      const canje = await confirmarCanjeQr(tx, actor, q, reloj);
      canjeId = canje.id;
    }
  }
  await tx.query(`UPDATE piloto.qr SET estado=$2,resuelto=$3,cliente_id=$4,compra_id=$5,canje_id=$6 WHERE id=$1`,
    [q.id,destino,reloj().toISOString(),cancelar ? null : actor.id,compraId,canjeId]);
  return presentar(await leer(tx, token, reloj()), actor);
}

export async function atenderQr(contexto) {
  const { db, actor, ruta, metodo, datos, ahora, reloj } = contexto;
  exigir(!actor.admin, 403, 'Ingresá con la cuenta de la caja o la billetera.');
  if (metodo === 'GET' && ruta === '/api/qr') {
    exigir(actor.local_id, 403, 'Los códigos se consultan en caja.');
    const recientes = await db.query(`WITH ultimos AS (
        SELECT id FROM piloto.qr WHERE caja_id=$2 ORDER BY creado DESC,id LIMIT 20
      ), codigos AS (
        ${consulta} WHERE q.caja_id=$2 AND
          ((q.estado='pendiente' AND q.vence >= $1) OR q.id IN (SELECT id FROM ultimos))
      ) SELECT * FROM codigos WHERE situacion='pendiente' OR id IN (SELECT id FROM ultimos)
        ORDER BY creado DESC,id`, [ahora.toISOString(), actor.id]);
    return recientes.rows.map(q => presentar(q, actor));
  }
  exigir(metodo === 'POST' && typeof datos.token === 'string' && /^[A-Za-z0-9_-]{32}$/.test(datos.token), 400, 'El código QR es inválido.');
  if (ruta === '/api/qr/emitir') {
    exigir(actor.local_id, 403, 'La caja genera el QR.');
    return db.transaction(tx => emitir(tx, actor, datos, reloj));
  }
  if (ruta === '/api/qr/ver') {
    const q = await leer(db, datos.token, ahora);
    exigir(q && (!actor.local_id || actor.id === q.caja_id), 404, 'No encontramos este código.');
    return presentar(q, actor);
  }
  if (['/api/qr/confirmar','/api/qr/cancelar','/api/qr/rechazar'].includes(ruta)) {
    return db.transaction(tx => resolver(tx, contexto));
  }
  throw new ErrorApi(404, 'No encontramos esa operación de QR.');
}
