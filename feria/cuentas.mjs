import { randomBytes, randomUUID, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { digest, nuevaClave } from '../server/accesos.mjs';
import { ErrorApi, exigir } from '../server/error-api.mjs';
import { comprobarInvitado } from './invitados.mjs';

export async function instalarCuentas(tx) {
  await tx.query(`CREATE TABLE IF NOT EXISTS piloto.feria_cuentas (
    cuenta_id text PRIMARY KEY REFERENCES piloto.cuentas(id),
    email text UNIQUE NOT NULL CHECK (email = lower(btrim(email))),
    password_hash text, google_sub text UNIQUE,
    CHECK (password_hash IS NOT NULL OR google_sub IS NOT NULL)
  )`);
}

const scryptAsync = promisify(scrypt);
const parametros = { N: 32768, r: 8, p: 3, maxmem: 48 * 1024 * 1024 };
const version = ['scrypt', parametros.N, parametros.r, parametros.p].join('-');
const intentos = new WeakMap();
let enCurso = 0;
const denegado = 'El correo o la contraseña son incorrectos.';
const ocupado = 'Hay muchos intentos en este momento. Probá de nuevo en unos minutos.';
const existente = 'Ya hay una cuenta con ese correo. Ingresá con tu método habitual.';
const permiso = (ok) => exigir(ok, 403, 'Esta opción es solo para visitantes.');
const activo = 'a.habilitada AND a.local_id IS NULL AND NOT a.admin AND NOT a.gestiona_promociones';

function correo(email) {
  const valor = typeof email === 'string' ? email.trim().toLowerCase() : '';
  const [usuario, dominio, ...extra] = valor.split('@');
  exigir(
    valor.length <= 254 &&
      usuario.length <= 64 &&
      !extra.length &&
      /^[a-z0-9.!#$%&'*+/=?^_{|}~-]+$/.test(usuario) &&
      !usuario.startsWith('.') &&
      !usuario.endsWith('.') &&
      !usuario.includes('..') &&
      dominio?.includes('.') &&
      dominio.split('.').every((parte) => /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(parte)),
    400,
    'Ingresá un correo válido.',
  );
  return valor;
}

// Una sola API por feria. Limitar memoria, trabajo simultáneo y reintentos por correo
// incluso si el correo no existe. No guardar contraseñas ni correos en el contador.
function reservar(db, email, ahora) {
  if (!intentos.has(db)) intentos.set(db, new Map());
  const lista = intentos.get(db),
    id = digest(email);
  let intento = lista.get(id);
  if (!intento || intento.vence <= +ahora) {
    if (lista.size >= 4096) {
      for (const [clave, valor] of lista) if (valor.vence <= +ahora) lista.delete(clave);
      exigir(lista.size < 4096 || intento, 429, ocupado);
    }
    intento = { cantidad: 0, vence: +ahora + 600000 };
    lista.set(id, intento);
  }
  exigir(intento.cantidad < 8, 429, 'Demasiados intentos. Esperá 10 minutos antes de volver a probar.');
  intento.cantidad++;
  return () => {
    if (lista.get(id) === intento) lista.delete(id);
  };
}

async function conCorreo(db, datos, ahora, fn) {
  const email = correo(datos?.email),
    password = datos?.password;
  const largo = typeof password === 'string' && password.isWellFormed() ? [...password].length : 0;
  exigir(largo >= 10 && largo <= 128 && password.trim(), 400, 'Usá una contraseña de 10 a 128 caracteres.');
  exigir(enCurso < 4, 429, ocupado);
  const limpiar = reservar(db, email, ahora);
  enCurso++;
  try {
    const resultado = await fn(email, password);
    limpiar();
    return resultado;
  } finally {
    enCurso--;
  }
}

async function nuevaSesion(tx, id, ahora, convertida = false) {
  const sesion = nuevaClave();
  await tx.query('INSERT INTO piloto.sesiones(hash,cuenta_id,vence) VALUES($1,$2,$3)', [
    digest(sesion),
    id,
    new Date(+ahora + 86400000),
  ]);
  return { sesion, convertida };
}

// Ingresar a otra cuenta conserva la cookie de invitado y su saldo, sin fusionarlos.
async function permitirCambio(tx, actor, ahora) {
  if (!actor) return;
  permiso(actor.guest);
  await comprobarInvitado(tx, actor, ahora, true);
  const { rows } = await tx.query(
    "SELECT 1 FROM piloto.feria_turnos WHERE cliente_id=$1 AND estado IN ('wait','approve') AND vence>$2",
    [actor.id, ahora],
  );
  exigir(!rows.length, 409, 'Terminá o cancelá tu turno antes de cambiar de billetera.');
}

async function alta(tx, actor, ahora, email, hash, sub) {
  const id = actor?.id ?? randomUUID();
  const inaccesible = digest(nuevaClave());
  if (actor) {
    permiso(actor.guest || actor.dni);
    if (actor.guest) await comprobarInvitado(tx, actor, ahora, true);
    const { rows } = await tx.query(
      `UPDATE piloto.cuentas a SET clave_hash=$2, nombre=CASE WHEN dni IS NULL THEN 'Visitante' ELSE nombre END
       WHERE a.id=$1 AND ${activo} AND (a.dni IS NULL)=$3
       AND NOT EXISTS (SELECT 1 FROM piloto.feria_cuentas f WHERE f.cuenta_id=a.id) RETURNING id`,
      [id, inaccesible, !!actor.guest],
    );
    exigir(rows.length, 409, 'Esta billetera ya cambió. Volvé a ingresar.');
    if (actor.guest) await tx.query('DELETE FROM piloto.feria_invitados WHERE cuenta_id=$1', [id]);
    else await tx.query('DELETE FROM piloto.sesiones WHERE cuenta_id=$1', [id]);
  } else {
    await tx.query("INSERT INTO piloto.cuentas(id,nombre,clave_hash) VALUES($1,'Visitante',$2)", [
      id,
      inaccesible,
    ]);
  }
  await tx.query(
    'INSERT INTO piloto.feria_cuentas(cuenta_id,email,password_hash,google_sub) VALUES($1,$2,$3,$4)',
    [id, email, hash, sub],
  );
  return nuevaSesion(tx, id, ahora, !!actor?.guest);
}

async function guardar(db, fn) {
  try {
    return await db.transaction(fn);
  } catch (e) {
    if (e.code === '23505') throw new ErrorApi(409, existente);
    throw e;
  }
}

export async function registrarCorreo(db, actor, datos, ahora) {
  permiso(!actor || ((actor.guest || actor.dni) && !actor.admin && !actor.local_id));
  return conCorreo(db, datos, ahora, async (email, password) => {
    const sal = randomBytes(16);
    const clave = await scryptAsync(password, sal, 32, parametros);
    const hash = [version, sal.toString('base64url'), clave.toString('base64url')].join('$');
    return guardar(db, (tx) => alta(tx, actor, ahora, email, hash, null));
  });
}

export async function ingresarCorreo(db, actor, datos, ahora) {
  permiso(!actor || actor.guest);
  return conCorreo(db, datos, ahora, async (email, password) => {
    const { rows } = await db.query('SELECT password_hash FROM piloto.feria_cuentas WHERE email=$1', [email]);
    const hash = rows[0]?.password_hash;
    const [tipo, sal, guardada] = (hash || '').split('$');
    // Ejecutar la misma derivación para correos no registrados o cuentas solo de Google.
    const clave = await scryptAsync(
      password,
      sal ? Buffer.from(sal, 'base64url') : randomBytes(16),
      32,
      parametros,
    );
    const esperada = guardada ? Buffer.from(guardada, 'base64url') : Buffer.alloc(32);
    exigir(
      esperada.length === clave.length && timingSafeEqual(clave, esperada) && tipo === version,
      401,
      denegado,
    );
    return db.transaction(async (tx) => {
      await permitirCambio(tx, actor, ahora);
      const { rows } = await tx.query(
        `SELECT a.id FROM piloto.feria_cuentas f JOIN piloto.cuentas a ON a.id=f.cuenta_id
         WHERE f.email=$1 AND f.password_hash=$2 AND ${activo} FOR SHARE`,
        [email, hash],
      );
      exigir(rows.length, 401, denegado);
      return nuevaSesion(tx, rows[0].id, ahora);
    });
  });
}

// Solo el verificador del servidor puede construir esta identidad a partir del token de Google.
export async function ingresarGoogle(db, actor, identidad, ahora, modo) {
  const email = correo(identidad?.email),
    sub = identidad?.sub;
  exigir(typeof sub === 'string' && /^[!-~]{1,255}$/.test(sub), 400, 'Revisá tu acceso de Google.');
  exigir(['entrar', 'guardar', 'vincular'].includes(modo), 400, 'Elegí cómo continuar con Google.');
  permiso(!actor || (!actor.admin && !actor.local_id));
  return guardar(db, async (tx) => {
    if (modo === 'vincular') {
      permiso(actor && !actor.guest);
      const { rows } = await tx.query(
        `UPDATE piloto.feria_cuentas f SET google_sub=$2 FROM piloto.cuentas a
         WHERE f.cuenta_id=a.id AND a.id=$1 AND f.email=$3 AND f.google_sub IS NULL
         AND f.password_hash IS NOT NULL AND ${activo} RETURNING a.id`,
        [actor.id, sub, email],
      );
      exigir(rows.length, 409, 'Elegí la cuenta de Google que usa el mismo correo que tu billetera.');
      // La cuenta ya está autenticada. Conservar su sesión evita dejar otra válida al salir.
      return { vinculada: true };
    }
    permiso(!actor || actor.guest || (actor.dni && modo === 'guardar'));
    const { rows } = await tx.query(
      `SELECT a.id,a.habilitada FROM piloto.feria_cuentas f JOIN piloto.cuentas a ON f.cuenta_id=a.id
       WHERE f.google_sub=$1 AND NOT a.admin AND a.local_id IS NULL AND NOT a.gestiona_promociones FOR SHARE`,
      [sub],
    );
    if (!rows.length) return alta(tx, actor, ahora, email, null, sub);
    exigir(modo === 'entrar', 409, existente);
    exigir(rows[0].habilitada, 401, 'No pudimos ingresar con esa cuenta de Google.');
    await permitirCambio(tx, actor, ahora);
    return nuevaSesion(tx, rows[0].id, ahora);
  });
}
