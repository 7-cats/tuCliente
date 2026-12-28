import { randomUUID } from 'node:crypto';
import { digest, nuevaClave } from '../server/accesos.mjs';
import { normalizarDni } from '../server/dni.mjs';
import { ErrorApi, exigir } from '../server/error-api.mjs';

// La referencia interna mantiene las claves foráneas del libro de movimientos.
// No tiene DNI, datos de contacto ni una clave de inicio de sesión utilizable.
export const esquemaInvitados = `CREATE TABLE IF NOT EXISTS piloto.feria_invitados (
  cuenta_id text PRIMARY KEY REFERENCES piloto.cuentas(id),
  hash text NOT NULL UNIQUE,
  vence timestamptz NOT NULL
)`;
const dia = 86400;
export const duracion = 400 * dia;
const limite = (ahora) => new Date(+ahora + duracion * 1000);
const valida = (valor) => typeof valor === 'string' && /^[A-Za-z0-9_-]{32}$/.test(valor);

export function datosVisitante(a) {
  const dni = normalizarDni(a.dni);
  const nombre = typeof a.nombre === 'string' ? a.nombre.trim() : '';
  exigir(
    dni && /^[\p{L}][\p{L} .'-]{1,39}$/u.test(nombre),
    400,
    'Ingresá un nombre y un DNI de prueba válidos.',
  );
  return { dni, nombre };
}

export async function iniciar(db, ahora) {
  const token = nuevaClave(),
    id = randomUUID();
  await db.transaction(async (tx) => {
    await tx.query("INSERT INTO piloto.cuentas(id,nombre,clave_hash) VALUES($1,'Invitado',$2)", [
      id,
      digest(nuevaClave()),
    ]);
    await tx.query('INSERT INTO piloto.feria_invitados(cuenta_id,hash,vence) VALUES($1,$2,$3)', [
      id,
      digest(token),
      limite(ahora),
    ]);
  });
  return token;
}

export async function identificar(db, token, ahora) {
  if (!valida(token)) return null;
  const hash = digest(token);
  const { rows } = await db.query(
    'SELECT a.id,a.nombre,i.vence FROM piloto.feria_invitados i JOIN piloto.cuentas a ON a.id=i.cuenta_id WHERE i.hash=$1 AND i.vence>$2 AND a.habilitada AND a.dni IS NULL AND a.local_id IS NULL AND NOT a.admin',
    [hash, ahora],
  );
  if (!rows.length) return null;
  const { id, nombre, vence } = rows[0];
  const renovar = +limite(ahora) - +new Date(vence) >= dia * 1000;
  if (renovar)
    await db.query('UPDATE piloto.feria_invitados SET vence=greatest(vence,$2) WHERE hash=$1', [
      hash,
      limite(ahora),
    ]);
  return {
    id,
    nombre,
    guest: true,
    renovar,
    dni: null,
    local_id: null,
    admin: false,
    gestiona_promociones: false,
  };
}

// Serializa la conversión con las lecturas y operaciones de esta billetera.
// Una petición autenticada antes del alta no puede seguir usándola después.
export async function comprobarInvitado(tx, actor, ahora, convertir = false) {
  if (!actor.guest) return;
  const r = await tx.query(
    'SELECT cuenta_id FROM piloto.feria_invitados WHERE cuenta_id=$1 AND vence>$2 FOR ' +
      (convertir ? 'UPDATE' : 'SHARE'),
    [actor.id, ahora],
  );
  exigir(r.rows.length, 401, 'Esta billetera ya tiene cuenta o el acceso venció. Ingresá con tu clave.');
}

export async function registrar(db, actor, a, ahora) {
  exigir(actor.guest, 403, 'Solo podés guardar tu propia billetera de invitado.');
  const { dni, nombre } = datosVisitante(a);
  exigir(valida(a.clave), 400, 'Generá una clave privada para tu billetera.');
  const sesion = nuevaClave();
  try {
    await db.transaction(async (tx) => {
      await comprobarInvitado(tx, actor, ahora, true);
      const r = await tx.query(
        'UPDATE piloto.cuentas SET dni=$2,nombre=$3,clave_hash=$4 WHERE id=$1 AND habilitada AND dni IS NULL AND local_id IS NULL AND NOT admin RETURNING id',
        [actor.id, dni, nombre, digest(a.clave)],
      );
      exigir(r.rows.length, 409, 'No pudimos guardar esta billetera.');
      await tx.query('DELETE FROM piloto.feria_invitados WHERE cuenta_id=$1', [actor.id]);
      await tx.query('INSERT INTO piloto.sesiones(hash,cuenta_id,vence) VALUES($1,$2,$3)', [
        digest(sesion),
        actor.id,
        new Date(+ahora + dia * 1000),
      ]);
    });
  } catch (e) {
    if (e.code === '23505')
      throw new ErrorApi(
        409,
        'Ese DNI o esa clave ya están registrados. Tu saldo de invitado sigue intacto.',
      );
    throw e;
  }
  return sesion;
}
