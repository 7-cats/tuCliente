import { exigir } from './error-api.mjs';

const zona = 'America/Argentina/Buenos_Aires';
const formatoDia = new Intl.DateTimeFormat('sv-SE', { timeZone: zona });
const diaMs = 86_400_000;

// Cada operación aporta al día en que se registró. Solo la acreditación suma
// ventas y tickets, aun si el mismo comprobante tiene uno o más canjes.
const movimientos = `
  WITH hechos AS (
    SELECT local_id, acreditado AS fecha, pagado, aporte, credito, comision,
      0 AS canje, 0 AS sellos, 0 AS devuelto
    FROM piloto.compras WHERE ($1::text IS NULL OR local_id=$1) AND acreditado BETWEEN $2 AND $3
    UNION ALL
    SELECT local_id, resuelto, 0, 0, 0, 0, importe, sellos, 0
    FROM piloto.canjes WHERE estado='confirmado' AND ($1 IS NULL OR local_id=$1) AND resuelto BETWEEN $2 AND $3
    UNION ALL
    SELECT c.local_id, d.devuelto, 0, 0, 0, 0, 0, 0, c.importe
    FROM piloto.devoluciones d JOIN piloto.canjes c ON c.id=d.canje_id
    WHERE ($1 IS NULL OR c.local_id=$1) AND d.devuelto BETWEEN $2 AND $3
  )
  SELECT local_id, to_char(fecha AT TIME ZONE '${zona}', 'YYYY-MM-DD') AS fecha,
    sum(pagado) AS ventas, count(*) FILTER (WHERE pagado>0) AS compras,
    sum(aporte) AS aportes, sum(credito) AS creditos, sum(comision) AS comision,
    count(*) FILTER (WHERE canje>0) AS canjes, sum(canje) AS canjeado, sum(sellos) AS sellos,
    count(*) FILTER (WHERE devuelto>0) AS devoluciones, sum(devuelto) AS devuelto
  FROM hechos GROUP BY 1,2`;

// El canje y la acreditación pueden ocurrir en días distintos. Para medir
// visitas se toma el primer movimiento del cliente en cada comprobante.
const visitas = `
  WITH eventos AS (
    SELECT local_id, cliente_id, tipo, punto, numero, acreditado AS fecha, NULL::timestamptz AS canje
    FROM piloto.compras WHERE ($1::text IS NULL OR local_id=$1) AND acreditado <= $3
    UNION ALL
    SELECT local_id, cliente_id, tipo, punto, numero, resuelto, resuelto
    FROM piloto.canjes WHERE estado='confirmado' AND ($1 IS NULL OR local_id=$1) AND resuelto <= $3
  ), tickets AS (
    SELECT local_id, cliente_id, min(fecha) AS visita, min(canje) AS canje,
      row_number() OVER (PARTITION BY local_id, cliente_id ORDER BY min(fecha), tipo, punto, numero) AS orden
    FROM eventos GROUP BY local_id, cliente_id, tipo, punto, numero
  ), clientes AS (
    SELECT visita >= $4 AS actual, cliente_id,
      count(DISTINCT (visita AT TIME ZONE '${zona}')::date) AS dias,
      count(*) FILTER (WHERE orden=1 AND canje IS NOT NULL AND EXISTS (
        SELECT 1 FROM piloto.compras p WHERE p.cliente_id=t.cliente_id
          AND p.local_id<>t.local_id AND p.acreditado<t.canje
      )) AS desde_red
    FROM tickets t WHERE visita >= $2 GROUP BY 1,2
  )
  SELECT actual, count(*) AS clientes, count(*) FILTER (WHERE dias>=2) AS recurrentes,
    sum(desde_red) AS primeras
  FROM clientes GROUP BY actual`;

const beneficios = `
  SELECT local_id, titulo, promo_id IS NOT NULL AS promocion, count(*) AS cantidad, sum(importe) AS importe
  FROM piloto.canjes WHERE estado='confirmado' AND ($1::text IS NULL OR local_id=$1)
    AND resuelto BETWEEN $2 AND $3
  GROUP BY local_id, promo_id, titulo ORDER BY cantidad DESC, importe DESC, titulo, local_id`;

// Los reclamos se agrupan por presentación para poder seguir cuántos de los
// recibidos en el período quedan pendientes, incluso si cambia el mes.
const usoQr = `
  SELECT (SELECT count(*) FROM piloto.qr WHERE ($1::text IS NULL OR local_id=$1)
    AND operacion='compra' AND estado='confirmado' AND resuelto BETWEEN $2 AND $3) AS caja,
    count(*) AS facturas, count(*) FILTER (WHERE estado='pendiente') AS pendientes,
    count(*) FILTER (WHERE estado='acreditado') AS acreditadas,
    count(*) FILTER (WHERE estado='rechazado') AS rechazadas,
    round(avg(extract(epoch FROM resuelto-creado))) AS segundos
  FROM piloto.reclamos WHERE ($1 IS NULL OR local_id=$1) AND creado BETWEEN $2 AND $3`;

function totales() {
  return { ventas: 0, compras: 0, aportes: 0, creditos: 0, comision: 0, canjes: 0,
    canjeado: 0, sellos: 0, devoluciones: 0, devuelto: 0 };
}

function sumar(destino, fila) {
  for (const campo of Object.keys(totales())) destino[campo] += Number(fila[campo]);
}

function periodo(desde, hasta) {
  return { desde, hasta, ...totales(), clientes: 0, recurrentes: 0, primeras: 0 };
}

export async function obtenerMetricas(db, actor, datos, ahora) {
  exigir(actor.admin || (actor.local_id && actor.gestiona_promociones), 403,
    'Solo el responsable del comercio y la administración pueden consultar las métricas.');
  const dias = datos.dias ?? '30';
  exigir(['7', '30', '90'].includes(dias), 400, 'Elegí un período de 7, 30 o 90 días.');
  exigir(actor.admin || !datos.local || datos.local === actor.local_id, 403, 'Solo podés consultar tu local.');
  const local = actor.admin ? datos.local || null : actor.local_id;
  const cantidad = Number(dias);
  const hoy = Date.parse(formatoDia.format(ahora));
  const fecha = desplazamiento => new Date(hoy + desplazamiento * diaMs).toISOString().slice(0, 10);
  const actual = periodo(fecha(1 - cantidad), fecha(0));
  const anterior = periodo(fecha(1 - 2 * cantidad), fecha(-cantidad));
  const serie = new Map();
  for (let i = 1 - cantidad; i <= 0; i++) serie.set(fecha(i), { fecha: fecha(i), ...totales() });

  return db.transaction(async tx => {
    await tx.query('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ, READ ONLY');
    const locales = (await tx.query(`SELECT id,nombre FROM piloto.locales
      WHERE $1::text IS NULL OR id=$1 ORDER BY nombre,id`, [actor.admin ? null : local])).rows;
    const porLocal = new Map(locales.map(l => [l.id, { ...l, ...totales() }]));
    exigir(!local || porLocal.has(local), 404, 'No encontramos ese comercio.');
    const inicio = anterior.desde + 'T00:00:00-03:00';
    const corte = actual.desde + 'T00:00:00-03:00';
    const fin = ahora.toISOString();
    const filas = (await tx.query(movimientos, [local, inicio, fin])).rows;
    for (const fila of filas) {
      if (fila.fecha < actual.desde) {
        sumar(anterior, fila);
      } else {
        sumar(actual, fila);
        sumar(serie.get(fila.fecha), fila);
        sumar(porLocal.get(fila.local_id), fila);
      }
    }
    const publico = (await tx.query(visitas, [local, inicio, fin, corte])).rows;
    for (const fila of publico) {
      const resultado = fila.actual ? actual : anterior;
      resultado.clientes = Number(fila.clientes);
      resultado.recurrentes = Number(fila.recurrentes);
      resultado.primeras = Number(fila.primeras);
    }
    const premios = (await tx.query(beneficios, [local, corte, fin])).rows;
    const qr = (await tx.query(usoQr, [local, corte, fin])).rows[0];
    return {
      actual, anterior, locales, serie: [...serie.values()],
      qr: {
        caja: Number(qr.caja), facturas: Number(qr.facturas), pendientes: Number(qr.pendientes),
        acreditadas: Number(qr.acreditadas), rechazadas: Number(qr.rechazadas),
        segundos: qr.segundos === null ? null : Number(qr.segundos),
      },
      porLocal: local ? [] : [...porLocal.values()].sort((a, b) => b.ventas - a.ventas),
      beneficios: premios.map(p => ({
        local: porLocal.get(p.local_id).nombre, titulo: p.titulo, promocion: p.promocion,
        cantidad: Number(p.cantidad), importe: Number(p.importe),
      })),
    };
  });
}
