import { randomUUID } from 'node:crypto';
import { calcularCredito, MAX_PAGO_CENTAVOS } from '../shared/credito.mjs';
import { exigir, ErrorApi } from './error-api.mjs';

export const esquemaReclamos = [
  `CREATE TABLE IF NOT EXISTS piloto.reclamos (
    id uuid PRIMARY KEY, local_id text NOT NULL REFERENCES piloto.locales(id),
    cliente_id text NOT NULL REFERENCES piloto.cuentas(id), tipo text NOT NULL, punto integer NOT NULL, numero integer NOT NULL,
    emitido timestamptz NOT NULL, creado timestamptz NOT NULL, total bigint NOT NULL, pagado bigint NOT NULL,
    estado text NOT NULL DEFAULT 'pendiente' CHECK (estado IN ('pendiente','acreditado','rechazado')),
    resuelto timestamptz, cajero_id text REFERENCES piloto.cuentas(id), motivo text
  )`,
  `CREATE UNIQUE INDEX IF NOT EXISTS reclamo_activo ON piloto.reclamos(local_id,tipo,punto,numero,cliente_id)
    WHERE estado='pendiente'`,
  'CREATE INDEX IF NOT EXISTS reclamos_local ON piloto.reclamos(local_id,estado,creado)',
];

const tipos = new Map([[1,'Factura A'],[6,'Factura B'],[11,'Factura C']]);
const hosts = ['www.arca.gob.ar','arca.gob.ar','www.afip.gob.ar','afip.gob.ar'];
const dia = 86_400_000;
function leerFactura(enlace) {
  let f;
  try {
    const url = new URL(enlace);
    if (url.protocol !== 'https:' || !hosts.includes(url.hostname) || !/^\/fe\/qr\/?$/.test(url.pathname)) throw new Error();
    const base64 = url.searchParams.get('p').replaceAll(' ', '+');
    f = JSON.parse(Buffer.from(base64, 'base64').toString('utf8'));
  } catch { throw new ErrorApi(400,'Usá el QR de una factura electrónica de ARCA o AFIP. También podés pedir la carga en caja.'); }
  exigir(f?.ver === 1 && tipos.has(f.tipoCmp) && f.moneda === 'PES' && /^\d{11}$/.test(f.cuit)
    && Number.isInteger(f.ptoVta) && f.ptoVta > 0 && f.ptoVta <= 99999
    && Number.isInteger(f.nroCmp) && f.nroCmp > 0 && f.nroCmp <= 99999999
    && /^\d{4}-\d{2}-\d{2}$/.test(f.fecha) && /^\d{14}$/.test(f.codAut) && ['E','A'].includes(f.tipoCodAut),
    400,'Se admiten facturas electrónicas A, B y C en pesos con autorización y fecha.');
  const total = Math.round(f.importe * 100);
  exigir(Number.isFinite(f.importe) && total > 0 && total <= MAX_PAGO_CENTAVOS && Math.abs(f.importe * 100 - total) < 0.0001,
    400,'El importe del comprobante no es válido.');
  return { cuit: String(f.cuit), punto: f.ptoVta, tipo: tipos.get(f.tipoCmp), numero: f.nroCmp, fecha: f.fecha, total };
}

const ticket = f => f.tipo + ' ' + String(f.punto).padStart(5,'0') + '-' + String(f.numero).padStart(8,'0');

async function presentar(tx, actor, datos, ahora, enviar) {
  exigir(!actor.admin && !actor.local_id && actor.dni,403,'Ingresá con la billetera vinculada a tu DNI.');
  const f = leerFactura(datos.enlace);
  const l = (await tx.query(`SELECT id,nombre FROM piloto.locales WHERE cuit=$1 AND punto=$2 AND activo FOR NO KEY UPDATE`,
    [f.cuit,f.punto])).rows[0];
  exigir(l,404,'No encontramos ese CUIT y punto de venta en la red. Pedí la carga al local.');
  const ref = [l.id,f.tipo,f.punto,f.numero];
  const compra = await tx.query('SELECT id FROM piloto.compras WHERE local_id=$1 AND tipo=$2 AND punto=$3 AND numero=$4', ref);
  exigir(!compra.rows.length,409,'Ya se acreditó este comprobante.');
  const descuento = (await tx.query(`SELECT coalesce(sum(importe) FILTER (WHERE promo_id IS NULL),0) AS usado, min(total) AS bruto,
    bool_or(cliente_id<>$5) AS ajeno FROM piloto.canjes WHERE local_id=$1 AND tipo=$2 AND punto=$3 AND numero=$4 AND estado='confirmado'`,
  [...ref,actor.id])).rows[0];
  exigir(!descuento.ajeno,409,'El canje del ticket corresponde a otra billetera.');
  // Hay facturas que ya reflejan el descuento. La caja informó el bruto al pedir el canje.
  const pagado = descuento.bruto == null ? f.total : Number(descuento.bruto) - Number(descuento.usado);
  exigir(f.total === pagado || f.total === Number(descuento.bruto),409,
    'El importe de la factura difiere del total y del pago registrado con sellos. Pedí la revisión en caja.');
  exigir(pagado > 0 && calcularCredito(pagado).credito,422,'Este comprobante no genera crédito adicional.');
  const vista = { local:l.nombre, ticket:ticket(f), fecha:f.fecha, total:f.total, pagado, credito:calcularCredito(pagado).credito };
  if (!enviar) return vista;
  exigir(datos.pagado === pagado,409,'Cambió el pago en dinero. Volvé a leer el comprobante.');
  exigir(typeof datos.hora === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(datos.hora),400,'Ingresá la hora de emisión.');
  const fecha = f.fecha + 'T' + datos.hora;
  const emitido = new Date(fecha + ':00-03:00');
  exigir(Number.isFinite(+emitido) && new Date(+emitido - 10800000).toISOString().slice(0,16) === fecha,400,'La fecha del ticket no es válida.');
  const previo = await tx.query(`SELECT id,emitido,total,pagado FROM piloto.reclamos WHERE local_id=$1 AND tipo=$2 AND punto=$3 AND numero=$4
    AND cliente_id=$5 AND estado='pendiente'`, [...ref,actor.id]);
  if (previo.rows.length) {
    const anterior = previo.rows[0];
    exigir(Number(anterior.total) === f.total && Number(anterior.pagado) === pagado && +new Date(anterior.emitido) === +emitido,
      409,'Este comprobante ya está en revisión con otros datos.');
    return { id: anterior.id };
  }
  exigir(+ahora >= +emitido && +ahora - +emitido <= dia,422,'Revisá la hora de emisión. Tenés 24 horas para pedir el crédito.');
  const id = randomUUID();
  await tx.query(`INSERT INTO piloto.reclamos(local_id,tipo,punto,numero,cliente_id,id,emitido,creado,total,pagado)
    VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`, [...ref,actor.id,id,emitido.toISOString(),ahora.toISOString(),f.total,pagado]);
  return { id };
}

// La caja y el QR pueden completar el ticket mientras espera revisión.
export async function conciliarReclamos(tx, ref, cliente, cajero, ahora, pagado) {
  await tx.query(`UPDATE piloto.reclamos SET estado=CASE WHEN cliente_id=$5 THEN 'acreditado' ELSE 'rechazado' END,
    motivo=CASE WHEN cliente_id<>$5 THEN 'Comprobante ya utilizado' END,cajero_id=$6,resuelto=$7,
    pagado=CASE WHEN cliente_id=$5 THEN $8 ELSE pagado END
    WHERE local_id=$1 AND tipo=$2 AND punto=$3 AND numero=$4 AND estado='pendiente'`,
  [...ref,cliente,cajero,ahora.toISOString(),pagado]);
}

export async function atenderReclamos({ db, actor, ruta, metodo, datos, ahora, acreditar }) {
  if (metodo === 'GET' && ruta === '/api/reclamos') {
    const filtro = actor.admin ? 'TRUE' : actor.local_id ? 'r.local_id=$1' : 'r.cliente_id=$1';
    const lista = await db.query(`SELECT r.*,l.nombre AS local, a.nombre AS cliente, right(a.dni,4) AS documento
      FROM piloto.reclamos r JOIN piloto.locales l ON l.id=r.local_id JOIN piloto.cuentas a ON a.id=r.cliente_id
      WHERE ` + filtro + ` ORDER BY (r.estado='pendiente') DESC,r.creado DESC LIMIT 100`,
      actor.admin ? [] : [actor.local_id || actor.id]);
    return lista.rows.map(r => ({ id:r.id,estado:r.estado,local:r.local,cliente:r.cliente,documento:r.documento,ticket:ticket(r),
      emitido:r.emitido,creado:r.creado,total:Number(r.total),pagado:Number(r.pagado),motivo:r.motivo }));
  }
  exigir(metodo === 'POST',404,'Operación desconocida.');
  if (ruta === '/api/reclamos/leer' || ruta === '/api/reclamos') {
    return db.transaction(tx => presentar(tx,actor,datos,ahora,ruta === '/api/reclamos'));
  }
  exigir(actor.local_id,403,'La caja del comercio debe verificar la factura.');
  exigir(ruta === '/api/reclamos/resolver' && typeof datos.id === 'string' &&
    ['aprobar','rechazar'].includes(datos.accion),400,'Revisá la solicitud.');
  return db.transaction(async tx => {
    await tx.query('SELECT id FROM piloto.locales WHERE id=$1 FOR NO KEY UPDATE',[actor.local_id]);
    const r = (await tx.query('SELECT * FROM piloto.reclamos WHERE id::text=$1 AND local_id=$2 FOR UPDATE',
      [datos.id,actor.local_id])).rows[0];
    exigir(r,404,'No encontramos ese reclamo en tu local.');
    const estado = datos.accion === 'aprobar' ? 'acreditado' : 'rechazado';
    if (r.estado === estado) return { estado };
    exigir(r.estado === 'pendiente',409,'El reclamo ya se resolvió.');
    if (estado === 'rechazado') {
      const motivo = typeof datos.motivo === 'string' ? datos.motivo.trim() : '';
      exigir(motivo && motivo.length <= 160,400,'Indicá el motivo del rechazo.');
      await tx.query(`UPDATE piloto.reclamos SET estado='rechazado',resuelto=$2,cajero_id=$3,motivo=$4 WHERE id=$1`,
        [r.id,ahora.toISOString(),actor.id,motivo]);
    } else {
      const pagado = datos.pagado;
      exigir(Number.isSafeInteger(pagado) && pagado > 0 && pagado <= Number(r.pagado),400,'Revisá el pago en dinero.');
      await acreditar(tx,actor,{clienteId:r.cliente_id,tipo:r.tipo,numero:r.numero,emitido:new Date(r.emitido).toISOString(),
        pagado},ahora,new Date(r.creado));
    }
    return { estado };
  });
}
