import { randomUUID } from 'node:crypto';
import sharp from 'sharp';
import { ErrorApi, exigir } from '../server/error-api.mjs';
import { maxFotoBytes as maxBytes, ladoFoto as lado } from './modelo.mjs';

const invalida = 'Elegí una foto JPEG válida de hasta 800 × 800 píxeles.';
const ausente = 'La foto no está disponible.';

export async function instalarFotos(tx) {
  // Las consultas periódicas de la feria solo necesitan la versión de la foto.
  await tx.query('ALTER TABLE piloto.promociones ADD COLUMN IF NOT EXISTS foto_id text');
  await tx.query(`CREATE TABLE IF NOT EXISTS piloto.feria_fotos (
    local_id text NOT NULL, beneficio_id text NOT NULL, datos bytea NOT NULL,
    PRIMARY KEY (local_id, beneficio_id),
    FOREIGN KEY (local_id, beneficio_id) REFERENCES piloto.promociones(local_id, id) ON DELETE CASCADE
  )`);
}

async function procesar(photo) {
  exigir(typeof photo === 'string' && photo.length > 0, 400, invalida);
  exigir(photo.length <= (maxBytes * 4) / 3, 413, 'La foto supera los 180 KB.');
  const bytes = Buffer.from(photo, 'base64');
  exigir(
    bytes.toString('base64') === photo && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff,
    400,
    invalida,
  );
  try {
    const imagen = sharp(bytes, { limitInputPixels: lado * lado, failOn: 'warning' });
    const { format, width, height } = await imagen.metadata();
    exigir(format === 'jpeg' && width <= lado && height <= lado, 400, invalida);
    // Decodificar y volver a codificar elimina los metadatos privados del original.
    return await imagen.autoOrient().jpeg({ quality: 82 }).toBuffer();
  } catch {
    throw new ErrorApi(400, invalida);
  }
}

export async function guardarFoto(tx, local, id, photo) {
  if (photo === null) {
    await tx.query('DELETE FROM piloto.feria_fotos WHERE local_id=$1 AND beneficio_id=$2', [local, id]);
  } else {
    const datos = await procesar(photo);
    await tx.query(
      `INSERT INTO piloto.feria_fotos(local_id,beneficio_id,datos) VALUES($1,$2,$3)
       ON CONFLICT (local_id, beneficio_id) DO UPDATE SET datos=EXCLUDED.datos`,
      [local, id, datos],
    );
  }
  await tx.query('UPDATE piloto.promociones SET foto_id=$3 WHERE local_id=$1 AND id=$2', [
    local,
    id,
    photo === null ? null : randomUUID(),
  ]);
}

export function urlFoto(local, id, version) {
  if (!version) return null;
  return '/api/feria/foto?' + new URLSearchParams({ puesto: local, beneficio: id, v: version });
}

export async function leerFoto(db, actor, params, etag) {
  const local = params.get('puesto'),
    id = params.get('beneficio'),
    version = params.get('v');
  exigir(local && id && version, 404, ausente);
  const responsable = actor.local_id === local && actor.gestiona_promociones;
  const tag = '"' + version + '"';
  // Incluso una revalidación del navegador verifica permisos y versión en la base.
  const { rows } = await db.query(
    `SELECT CASE WHEN $5 THEN NULL ELSE f.datos END AS datos
       FROM piloto.promociones p JOIN piloto.locales l ON p.local_id=l.id
       JOIN piloto.feria_fotos f ON f.local_id=p.local_id AND f.beneficio_id=p.id
      WHERE p.local_id=$1 AND p.id=$2 AND p.foto_id=$3 AND l.activo AND (p.activa OR $4)`,
    [local, id, version, !!responsable, etag === tag],
  );
  exigir(rows.length, 404, ausente);
  return { etag: tag, datos: rows[0].datos && Buffer.from(rows[0].datos) };
}
