import { digest } from './accesos.mjs';
import { exigir, ErrorApi } from './error-api.mjs';
import { listarQrPendientes } from './qr.mjs';

const campos = 'id,nombre,punto,rubro,direccion,horarios,latitud,longitud,cuit,activo,revision';
const esToken = valor => typeof valor === 'string' && /^[A-Za-z0-9_-]{32}$/.test(valor);
const texto = (valor, max, obligatorio = false) => {
  const limpio = typeof valor === 'string' ? valor.trim().replace(/\s+/g, ' ') : '';
  exigir(limpio.length <= max && (!obligatorio || limpio), 400, 'Revisá los datos de la ficha.');
  return limpio;
};

function ficha(data) {
  const { latitud = null, longitud = null, punto } = data;
  const cuit = texto(data.cuit, 15).replace(/[- ]/g, '') || null;
  exigir(!cuit || /^\d{11}$/.test(cuit), 400, 'El CUIT debe tener 11 dígitos.');
  exigir(Number.isInteger(punto) && punto >= 1 && punto <= 99999, 400, 'Revisá el punto de venta.');
  exigir((latitud === null && longitud === null) || (Number.isFinite(latitud) && Math.abs(latitud) <= 85 &&
    Number.isFinite(longitud) && Math.abs(longitud) <= 180), 400, 'Revisá las dos coordenadas del mapa.');
  return [texto(data.nombre, 100, true), punto, texto(data.rubro, 60), texto(data.direccion, 180),
    texto(data.horarios, 160), latitud, longitud, cuit];
}

export async function registrarCambio(tx, actor, local, accion, ahora) {
  await tx.query('INSERT INTO piloto.actividad_admin(actor,local_id,accion,fecha) VALUES($1,$2,$3,$4)',
    [actor.id, local, accion, ahora.toISOString()]);
}

async function guardarFicha(tx, data, actual) {
  const valores = ficha(data);
  if (!actual) {
    exigir(esToken(data.id), 400, 'Volvé a iniciar el alta del local.');
    return (await tx.query(`INSERT INTO piloto.locales (id,nombre,punto,rubro,direccion,horarios,latitud,longitud,cuit)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING ` + campos, [data.id, ...valores])).rows[0];
  }
  exigir(actual.punto === data.punto, 409, 'El punto de venta pertenece a este local y es fijo.');
  exigir(actual.revision === data.revision, 409, 'La ficha cambió. Actualizá la lista para editar la versión vigente.');
  return (await tx.query(`UPDATE piloto.locales SET nombre=$2,punto=$3,rubro=$4,direccion=$5,horarios=$6,
    latitud=$7,longitud=$8,cuit=$9,revision=revision+1 WHERE id=$1 RETURNING ` + campos, [data.id, ...valores])).rows[0];
}

export async function atenderAdmin({ db, actor, ruta, metodo, datos, ahora }) {
  exigir(actor.admin, 403, 'Esta sección es exclusiva de administración.');
  if (metodo === 'GET' && ruta === '/api/admin') {
    const locales = (await db.query('SELECT ' + campos + ' FROM piloto.locales ORDER BY activo DESC,nombre,id')).rows;
    const cajas = (await db.query(`SELECT id,nombre,local_id AS "localId",gestiona_promociones AS responsable,habilitada
      FROM piloto.cuentas WHERE local_id IS NOT NULL ORDER BY nombre,id`)).rows;
    const actividad = (await db.query(`SELECT a.id::text,a.accion,a.fecha,l.nombre AS local,c.nombre AS autor
      FROM piloto.actividad_admin a JOIN piloto.locales l ON l.id=a.local_id JOIN piloto.cuentas c ON c.id=a.actor
      ORDER BY fecha DESC,a.id DESC LIMIT 50`)).rows;
    return { locales, cajas, actividad };
  }
  if (metodo === 'GET' && ruta === '/api/admin/pendientes') {
    return { codigos: await listarQrPendientes(db, ahora) };
  }
  exigir(metodo === 'POST', 404, 'Operación desconocida.');
  const { id, cajaId, habilitada, activo, clave } = datos;
  exigir(typeof id === 'string' && id.length > 0 && id.length <= 100, 400, 'Elegí un local.');
  try {
    return await db.transaction(async tx => {
      const local = (await tx.query('SELECT ' + campos + ' FROM piloto.locales WHERE id=$1 FOR UPDATE', [id])).rows[0];
      const registrar = accion => registrarCambio(tx, actor, id, accion, ahora);
      if (ruta === '/api/admin/local') {
        if (datos.revision === 0 && local) {
          exigir(ficha(datos).every((v,i) => v === ficha(local)[i]),409,'El local ya existe con otros datos.');
          return local;
        }
        exigir(datos.revision === 0 || local,404,'No encontramos ese local.');
        const guardado = await guardarFicha(tx, datos, local);
        await registrar(local ? 'Editó la ficha' : 'Registró el comercio');
        return guardado;
      }
      exigir(local, 404, 'No encontramos ese local.');
      if (ruta === '/api/admin/estado') {
        exigir(typeof activo === 'boolean', 400, 'Elegí un estado.');
        if (local.activo === activo) return { activo };
        exigir(datos.revision === local.revision,409,'El comercio cambió. Actualizá la lista.');
        await tx.query('UPDATE piloto.locales SET activo=$2,revision=revision+1 WHERE id=$1', [id, activo]);
        if (!activo) {
          await tx.query('DELETE FROM piloto.sesiones WHERE cuenta_id IN (SELECT id FROM piloto.cuentas WHERE local_id=$1)', [id]);
          await tx.query(`UPDATE piloto.qr SET estado='cancelado',resuelto=$2
            WHERE local_id=$1 AND estado='pendiente' AND vence>=$2`, [id,ahora.toISOString()]);
          await tx.query(`UPDATE piloto.canjes SET estado='cancelado',resuelto=$2
            WHERE local_id=$1 AND estado='pendiente' AND vence>$2`, [id, ahora.toISOString()]);
        }
        await registrar(activo ? 'Reactivó el comercio' : 'Pausó el comercio');
        return { activo };
      }
      if (ruta === '/api/admin/caja') {
        const nombre = texto(datos.nombre, 100, true);
        exigir(esToken(cajaId) && esToken(clave) && typeof datos.responsable === 'boolean',400,'Revisá el acceso de caja.');
        const creada = await tx.query(`INSERT INTO piloto.cuentas(id,nombre,local_id,clave_hash,gestiona_promociones)
          VALUES($1,$2,$3,$4,$5) ON CONFLICT DO NOTHING RETURNING id`, [cajaId,nombre,id,digest(clave),datos.responsable]);
        if (!creada.rows.length) {
          const propia = await tx.query(`SELECT id FROM piloto.cuentas WHERE id=$1 AND nombre=$2 AND local_id=$3
            AND clave_hash=$4 AND gestiona_promociones=$5 AND habilitada`, [cajaId,nombre,id,digest(clave),datos.responsable]);
          exigir(propia.rows.length,409,'Ya existe ese acceso. Volvé a abrir el alta de caja.');
        } else await registrar('Creó el acceso de ' + nombre + (datos.responsable ? ' (responsable)' : ' (caja)'));
        return { id: cajaId };
      }
      if (ruta === '/api/admin/acceso') {
        exigir(typeof cajaId === 'string' && typeof habilitada === 'boolean',400,'Revisá la caja y el estado.');
        const cuenta = (await tx.query('SELECT nombre,habilitada FROM piloto.cuentas WHERE id=$1 AND local_id=$2 FOR UPDATE', [cajaId,id])).rows[0];
        exigir(cuenta,404,'No encontramos esa caja en el comercio.');
        if (cuenta.habilitada !== habilitada) {
          await tx.query('UPDATE piloto.cuentas SET habilitada=$2 WHERE id=$1', [cajaId,habilitada]);
          if (!habilitada) {
            await tx.query('DELETE FROM piloto.sesiones WHERE cuenta_id=$1', [cajaId]);
            await tx.query(`UPDATE piloto.qr SET estado='cancelado',resuelto=$2
              WHERE caja_id=$1 AND estado='pendiente' AND vence>=$2`, [cajaId,ahora.toISOString()]);
            await tx.query(`UPDATE piloto.canjes SET estado='cancelado',resuelto=$2
              WHERE iniciador=$1 AND estado='pendiente' AND vence>$2`, [cajaId,ahora.toISOString()]);
          }
          await registrar((habilitada ? 'Habilitó el acceso de ' : 'Deshabilitó el acceso de ') + cuenta.nombre);
        }
        return { habilitada };
      }
      throw new ErrorApi(404, 'Operación desconocida.');
    });
  } catch (error) {
    if (error.code === '23505') throw new ErrorApi(409,'Ya se registró ese punto de venta para el CUIT indicado.');
    throw error;
  }
}
