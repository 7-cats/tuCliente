import { randomBytes } from 'node:crypto';
import { MAX_PAGO_CENTAVOS, SELLO_CENTAVOS } from '../shared/credito.mjs';
import { normalizarDni } from './dni.mjs';
import { exigir } from './error-api.mjs';
import { asegurarPeriodoAbierto } from './liquidaciones.mjs';

const plazo = 5 * 60_000;
const datos = `SELECT c.*, l.nombre AS local, a.nombre AS cliente,
  EXISTS (SELECT 1 FROM piloto.devoluciones d WHERE d.canje_id=c.id) AS devuelto FROM piloto.canjes c
  JOIN piloto.locales l ON l.id=c.local_id JOIN piloto.cuentas a ON a.id=c.cliente_id`;
const codigoLimpio = valor => typeof valor === 'string' ? valor.trim().replace(/[- ]/g, '').toUpperCase() : '';

function presentar(c, actor, ahora) {
  const estado = c.estado === 'pendiente' && +new Date(c.vence) <= +ahora ? 'vencido' : c.estado;
  return { id: c.id, origen: c.origen, estado, devuelto: c.devuelto, local: c.local, cliente: c.cliente,
    titulo: c.titulo, detalle: c.detalle, sellos: c.sellos, importe: Number(c.importe), vence: c.vence,
    ticket: c.numero ? c.tipo + ' ' + String(c.punto).padStart(5, '0') + '-' + String(c.numero).padStart(8, '0') : null,
    total: c.total == null ? null : Number(c.total),
    esPromocion: Boolean(c.promo_id), puedeCancelar: estado === 'pendiente' && c.iniciador === actor.id,
    codigo: !actor.local_id && estado === 'pendiente' ? c.codigo : null };
}

export function ticket(data, promocion) {
  const { tipo, numero } = data;
  const total = promocion ? null : data.total;
  exigir(['Ticket','Factura A','Factura B','Factura C'].includes(tipo) && Number.isInteger(numero) && numero > 0 && numero <= 99999999,
    400, 'Revisá el tipo y número del ticket.');
  exigir(promocion || (Number.isSafeInteger(total) && total > 0 && total <= MAX_PAGO_CENTAVOS), 400, 'Ingresá el total de la venta antes del descuento.');
  return { tipo, numero, total };
}

async function saldo(db, cliente) {
  return Number((await db.query('SELECT coalesce(sum(credito),0) AS saldo FROM piloto.movimientos_billetera WHERE cliente_id=$1', [cliente])).rows[0].saldo);
}

export async function listarCanjes(db, actor, ahora) {
  const filtro = actor.local_id ? "c.local_id=$1 AND (c.origen='caja' OR c.estado='confirmado')" : 'c.cliente_id=$1';
  const rows = (await db.query(`WITH propios AS (` + datos + ' WHERE ' + filtro + `), ordenados AS (
    SELECT *, (estado='pendiente' AND vence>$2) AS activo, row_number() OVER
    (PARTITION BY (estado='pendiente' AND vence>$2) ORDER BY creado DESC,id) AS posicion FROM propios)
    SELECT * FROM ordenados WHERE activo OR posicion<=20 ORDER BY activo DESC,creado DESC,id`,
    [actor.local_id || actor.id, ahora.toISOString()])).rows;
  return rows.map(c => presentar(c, actor, ahora));
}

export async function buscarCodigo(db, actor, data, ahora) {
  exigir(actor.local_id, 403, 'El código se verifica en caja.');
  const c = (await db.query(datos + ' WHERE c.local_id=$1 AND c.codigo=$2', [actor.local_id, codigoLimpio(data.codigo)])).rows[0];
  exigir(c, 404, 'No encontramos ese código en este local.');
  return presentar(c, actor, ahora);
}

export async function oferta(db, local, promo, revision, sellos) {
  if (!promo) return { titulo: 'Descuento en la compra', detalle: '' };
  const p = (await db.query('SELECT * FROM piloto.promociones WHERE local_id=$1 AND id=$2 FOR SHARE', [local, promo])).rows[0];
  exigir(p?.activa && p.revision === revision && p.sellos === sellos, 409, 'La promoción cambió o está pausada. Revisá las condiciones vigentes.');
  return p;
}

export async function iniciarCanje(db, actor, data, reloj) {
  const { id, sellos } = data;
  const promo = data.promoId ?? null, revision = promo ? data.revision : null;
  exigir(typeof id === 'string' && /^[A-Za-z0-9_-]{32}$/.test(id) && Number.isInteger(sellos) && sellos > 0 && sellos <= 2147483647, 400, 'Elegí una cantidad entera de sellos.');
  exigir(promo === null || (typeof promo === 'string' && promo.length > 0 && Number.isInteger(revision)), 400, 'Revisá la promoción.');
  const caja = Boolean(actor.local_id), local = actor.local_id || data.localId;
  exigir(typeof local === 'string' && local.length <= 100, 400, 'Elegí un comercio.');
  const dni = caja ? normalizarDni(data.dni) : null;
  exigir(!caja || dni, 400, 'Ingresá un DNI válido.');
  const ref = caja ? ticket(data, promo) : null;
  const importe = sellos * SELLO_CENTAVOS;
  exigir(!ref || promo || importe <= ref.total, 422, 'El descuento supera el total de la venta.');
  return db.transaction(async tx => {
    const cliente = caja ? (await tx.query('SELECT id FROM piloto.cuentas WHERE dni=$1', [dni])).rows[0]?.id : actor.id;
    exigir(cliente, 404, 'No encontramos una billetera con ese DNI.');
    const recuperar = async () => {
      const c = (await tx.query(datos + ' WHERE c.id=$1', [id])).rows[0];
      if (!c) return null;
      exigir(c.iniciador === actor.id && c.cliente_id === cliente && c.local_id === local && c.sellos === sellos &&
        c.promo_id === promo && c.revision === revision && (!ref || (c.tipo === ref.tipo && c.numero === ref.numero &&
        (c.total === null ? null : Number(c.total)) === ref.total)), 409, 'Ese intento ya corresponde a otro canje.');
      return presentar(c, actor, reloj());
    };
    const previo = await recuperar();
    if (previo) return previo;
    exigir((await tx.query('SELECT id FROM piloto.locales WHERE id=$1 AND activo FOR SHARE', [local])).rows.length,
      404, 'No encontramos ese comercio activo.');
    const p = await oferta(tx, local, promo, revision, sellos);
    if (!caja) exigir(await saldo(tx, cliente) >= importe, 409, 'No tenés suficientes sellos para este canje.');
    const ahora = reloj();
    await tx.query(`INSERT INTO piloto.canjes(id,origen,cliente_id,local_id,iniciador,cajero_id,promo_id,revision,titulo,detalle,
      sellos,importe,codigo,creado,vence,tipo,punto,numero,total)
      VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19) ON CONFLICT(id) DO NOTHING`,
      [id,caja?'caja':'cliente',cliente,local,actor.id,caja?actor.id:null,promo,revision,p.titulo,p.detalle,sellos,importe,
       caja?null:randomBytes(6).toString('hex').toUpperCase(),ahora.toISOString(),new Date(+ahora+plazo).toISOString(),
       ref?.tipo ?? null,caja?actor.punto:null,ref?.numero ?? null,ref?.total ?? null]);
    return recuperar();
  });
}

export function resolverCanje(db, actor, data, reloj) {
  return db.transaction(tx => resolverEnTransaccion(tx, actor, data, reloj));
}

// La lectura y aprobación del QR se confirman junto con el débito, sin una
// solicitud intermedia que quede pendiente en la billetera si falla el canje.
export async function confirmarCanjeQr(tx, actor, qr, reloj) {
  const id = randomBytes(24).toString('base64url');
  await tx.query(`INSERT INTO piloto.canjes(id,origen,cliente_id,local_id,iniciador,cajero_id,promo_id,revision,titulo,detalle,
    sellos,importe,creado,vence,tipo,punto,numero,total)
    VALUES ($1,'caja',$2,$3,$4,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16)`,
    [id,actor.id,qr.local_id,qr.caja_id,qr.promo_id,qr.revision,qr.titulo,qr.detalle,qr.sellos,qr.importe,
      qr.creado,qr.vence,qr.tipo,qr.punto,qr.numero,qr.total]);
  return resolverEnTransaccion(tx,actor,{ id, accion: 'confirmar' },reloj,true);
}

async function resolverEnTransaccion(tx, actor, data, reloj, porQr = false) {
  const { id, accion } = data;
  exigir(typeof id === 'string' && ['confirmar','rechazar','cancelar'].includes(accion), 400, 'Revisá la operación de canje.');
  const filtro = actor.local_id ? "c.local_id=$2 AND (c.origen='caja' OR c.codigo=$3)" : 'c.cliente_id=$2';
  const args = actor.local_id ? [id,actor.local_id,codigoLimpio(data.codigo)] : [id,actor.id];
  // Administración también toma primero el local para cancelar sus solicitudes.
  const local = (await tx.query(`SELECT l.activo FROM piloto.locales l JOIN piloto.canjes c ON c.local_id=l.id
    WHERE c.id=$1 AND ${filtro} FOR NO KEY UPDATE OF l`, args)).rows[0];
  const c = (await tx.query(datos + ' WHERE c.id=$1 AND ' + filtro + ' FOR UPDATE OF c', args)).rows[0];
  exigir(c, 404, 'No encontramos ese canje.');
  const iniciador = c.iniciador === actor.id;
  const contraparte = actor.local_id ? c.origen === 'cliente' : c.origen === 'caja';
  exigir(accion === 'cancelar' ? iniciador : contraparte, 403, 'Esta acción corresponde a la otra parte del canje.');
  const destino = { confirmar: 'confirmado', rechazar: 'rechazado', cancelar: 'cancelado' }[accion];
  const ref = accion === 'confirmar' && actor.local_id ? ticket(data,c.promo_id) : { tipo:c.tipo, numero:c.numero, total:c.total===null?null:Number(c.total) };
  if (c.estado === destino) {
    exigir(!actor.local_id || accion !== 'confirmar' || (c.tipo === ref.tipo && c.numero === ref.numero && c.punto === actor.punto &&
      (c.total === null ? null : Number(c.total)) === ref.total), 409, 'El código ya se usó en otro ticket.');
    return presentar(c,actor,reloj());
  }
  exigir(c.estado === 'pendiente', 409, 'Este canje ya fue resuelto.');
  exigir(+new Date(c.vence) > +reloj(), 410, 'El canje venció. Iniciá uno nuevo.');
  if (accion === 'confirmar') {
    // Todas las salidas de la misma billetera se serializan antes de leer el saldo.
    await tx.query('SELECT id FROM piloto.cuentas WHERE id=$1 FOR NO KEY UPDATE', [c.cliente_id]);
    exigir(local?.activo, 409, 'El comercio está pausado.');
    const caja = actor.local_id ? actor.id : c.cajero_id;
    exigir((await tx.query('SELECT id FROM piloto.cuentas WHERE id=$1 AND habilitada FOR SHARE', [caja])).rows.length,
      409, 'Esa caja ya no está habilitada.');
    await oferta(tx,c.local_id,c.promo_id,c.revision,c.sellos);
    exigir(await saldo(tx,c.cliente_id) >= Number(c.importe), 409, 'Los sellos disponibles no alcanzan para este canje.');
    const clave = [c.local_id,ref.tipo,actor.punto ?? c.punto,ref.numero];
    const compra = (await tx.query('SELECT pagado, cliente_id FROM piloto.compras WHERE local_id=$1 AND tipo=$2 AND punto=$3 AND numero=$4', clave)).rows[0];
    exigir(!compra || compra.cliente_id === c.cliente_id, 409, 'El ticket ya se acreditó a otra billetera.');
    // Un QR representa el canje completo del ticket. Con código o DNI, varios
    // descuentos de la misma billetera siguen acotados al total de la compra.
    const aplicado = (await tx.query(`SELECT
      bool_or(c.cliente_id<>$5 OR q.id IS NOT NULL OR $6::boolean) AS incompatible,
      coalesce(sum(c.importe) FILTER (WHERE c.promo_id IS NULL),0) AS usado, min(c.total) AS total
      FROM piloto.canjes c LEFT JOIN piloto.qr q ON q.canje_id=c.id
      WHERE c.estado='confirmado' AND c.local_id=$1 AND c.tipo=$2 AND c.punto=$3 AND c.numero=$4`,
      [...clave, c.cliente_id, porQr])).rows[0];
    exigir(!aplicado.incompatible, 409, 'Ese ticket ya tiene un canje confirmado.');
    if (!c.promo_id) {
      const restante = ref.total - Number(aplicado.usado) - Number(c.importe);
      exigir((aplicado.total === null || Number(aplicado.total) === ref.total) && restante >= 0,
        409, 'El total del ticket no admite este descuento.');
      exigir(!compra || Number(compra.pagado) <= restante,
        409, 'El importe ya acreditado como pago en dinero no coincide con este descuento.');
    }
  }
  const ahora = reloj();
  exigir(+new Date(c.vence) > +ahora, 410, 'El canje venció. Iniciá uno nuevo.');
  if (accion === 'confirmar') await asegurarPeriodoAbierto(tx, ahora);
  await tx.query(`UPDATE piloto.canjes SET estado=$2,resuelto=$3,tipo=$4,numero=$5,total=$6,punto=$7,cajero_id=$8 WHERE id=$1`,
    [id,destino,ahora.toISOString(),ref.tipo,ref.numero,ref.total,actor.punto ?? c.punto,actor.local_id ? actor.id : c.cajero_id]);
  const final = (await tx.query(datos + ' WHERE c.id=$1',[id])).rows[0];
  return presentar(final,actor,ahora);
}
