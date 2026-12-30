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
  // Las cuentas de correo y Google ya existentes conservan su identidad y su hash.
  await tx.query(`ALTER TABLE piloto.feria_cuentas
    ALTER COLUMN email DROP NOT NULL,
    ADD COLUMN IF NOT EXISTS usuario text CHECK (usuario ~ '^[a-z][a-z0-9._-]{2,31}$')`);
  await tx.query(`CREATE UNIQUE INDEX IF NOT EXISTS feria_usuario
    ON piloto.feria_cuentas (usuario) WHERE usuario IS NOT NULL`);
  await tx.query(`DO $$ BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid='piloto.feria_cuentas'::regclass
      AND conname='feria_identificador') THEN
      ALTER TABLE piloto.feria_cuentas ADD CONSTRAINT feria_identificador
        CHECK ((email IS NOT NULL OR usuario IS NOT NULL) AND (google_sub IS NULL OR email IS NOT NULL));
    END IF;
  END $$`);
}

const scryptAsync = promisify(scrypt);
const parametros = { N: 32768, r: 8, p: 3, maxmem: 48 * 1024 * 1024 };
const version = ['scrypt', parametros.N, parametros.r, parametros.p].join('-');
const intentos = new WeakMap();
let enCurso = 0;
const denegado = 'El usuario, el correo o la contraseña son incorrectos.';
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

function nombreUsuario(valor, registro = false) {
  const usuario = typeof valor === 'string' ? valor.trim().toLowerCase() : '';
  exigir(
    /^[a-z][a-z0-9._-]{2,31}$/.test(usuario),
    400,
    'Elegí un usuario de 3 a 32 caracteres. Empezá con una letra y usá letras sin acentos, números, punto, guion o guion bajo.',
  );
  if (registro)
    exigir(
      !/^(?:admin|superadmin|organizacion|p[0-9]+[cr])$/.test(usuario),
      400,
      'Ese usuario está reservado. Elegí otro.',
    );
  return usuario;
}

function validarPassword(password) {
  const largo = typeof password === 'string' && password.isWellFormed() ? [...password].length : 0;
  exigir(largo >= 10 && largo <= 128 && password.trim(), 400, 'Usá una contraseña de 10 a 128 caracteres.');
}

async function crearHash(password) {
  const sal = randomBytes(16);
  const clave = await scryptAsync(password, sal, 32, parametros);
  return [version, sal.toString('base64url'), clave.toString('base64url')].join('$');
}

async function comprobarPassword(password, hash) {
  const [tipo, sal, guardada] = (hash || '').split('$');
  // También se ejecuta para identificadores desconocidos y cuentas sin contraseña.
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
}

// Una sola API por feria. Limitar memoria, trabajo simultáneo y reintentos por identificador.
// El contador no conserva el texto de los identificadores.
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

async function conLimite(db, identificador, ahora, fn) {
  exigir(enCurso < 4, 429, ocupado);
  const limpiar = reservar(db, identificador, ahora);
  enCurso++;
  try {
    const resultado = await fn();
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

async function alta(tx, actor, ahora, email, hash, sub, usuario = null) {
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
    'INSERT INTO piloto.feria_cuentas(cuenta_id,email,password_hash,google_sub,usuario) VALUES($1,$2,$3,$4,$5)',
    [id, email, hash, sub, usuario],
  );
  return nuevaSesion(tx, id, ahora, !!actor?.guest);
}

async function guardar(db, fn) {
  try {
    return await db.transaction(fn);
  } catch (e) {
    if (e.code === '23505')
      throw new ErrorApi(
        409,
        e.constraint === 'feria_usuario' ? 'Ese usuario ya está en uso. Elegí otro.' : existente,
      );
    throw e;
  }
}

// El registro público crea exclusivamente visitantes, con correo, usuario o ambos.
export async function registrarCorreo(db, actor, datos, ahora) {
  permiso(!actor || ((actor.guest || actor.dni) && !actor.admin && !actor.local_id));
  const usuario = datos?.usuario == null ? null : nombreUsuario(datos.usuario, true);
  const email = usuario && datos.email == null ? null : correo(datos?.email);
  validarPassword(datos.password);
  return conLimite(db, email || usuario, ahora, async () => {
    const hash = await crearHash(datos.password);
    return guardar(db, (tx) => alta(tx, actor, ahora, email, hash, null, usuario));
  });
}

// El usuario de personal se asigna desde la cuenta aprovisionada, nunca desde el formulario.
const personal = (a) => !!(a.admin || a.local_id);
async function bloquearCuenta(tx, id) {
  const { rows } = await tx.query(
    `SELECT a.id,a.admin,a.local_id FROM piloto.cuentas a
     WHERE a.id=$1 AND a.habilitada AND (a.local_id IS NULL OR EXISTS
       (SELECT 1 FROM piloto.locales l WHERE l.id=a.local_id AND l.activo)) FOR UPDATE OF a`,
    [id],
  );
  exigir(rows.length, 401, denegado);
  return rows[0];
}

export async function ingresarCorreo(db, actor, datos, ahora) {
  permiso(!actor || actor.guest);
  exigir(datos?.usuario == null || datos.email == null, 400, 'Ingresá solo tu usuario o tu correo.');
  const identificador = datos?.usuario == null ? correo(datos?.email) : nombreUsuario(datos.usuario);
  validarPassword(datos.password);
  return conLimite(db, identificador, ahora, async () => {
    const {
      rows: [cuenta],
    } = await db.query(
      'SELECT cuenta_id,password_hash FROM piloto.feria_cuentas WHERE email=$1 OR usuario=$1',
      [identificador],
    );
    await comprobarPassword(datos.password, cuenta?.password_hash);
    return db.transaction(async (tx) => {
      await permitirCambio(tx, actor, ahora);
      const a = await bloquearCuenta(tx, cuenta.cuenta_id);
      // Volver a leer después de bloquear la cuenta. Una rotación puede haber invalidado el hash.
      const {
        rows: [perfil],
      } = await tx.query(
        `SELECT usuario,email FROM piloto.feria_cuentas WHERE cuenta_id=$1
         AND (email=$2 OR usuario=$2) AND password_hash=$3 FOR SHARE`,
        [a.id, identificador, cuenta.password_hash],
      );
      exigir(perfil && (!personal(a) || (perfil.usuario === a.id && perfil.email === null)), 401, denegado);
      return nuevaSesion(tx, a.id, ahora);
    });
  });
}

export function perfil(actor, token) {
  if (!actor || !token || actor.guest || (!personal(actor) && !actor.acceso)) return;
  return {
    usuario: personal(actor) ? actor.id : actor.usuario,
    correo: !!actor.con_correo,
    tienePassword: !!actor.con_password,
    referencia: digest('cuenta:' + token),
  };
}

export async function cambiarCredenciales(db, actor, datos, ahora, token) {
  const cuenta = perfil(actor, token);
  exigir(cuenta, 403, 'Ingresá a tu cuenta para definir una contraseña.');
  exigir(datos.referencia === cuenta.referencia, 409, 'Cambió la sesión. Volvé a abrir Mi cuenta.');
  const usuarioIngresado = datos.usuario === undefined ? cuenta.usuario : datos.usuario;
  let usuario;
  if (personal(actor)) {
    exigir(usuarioIngresado === actor.id, 403, 'El usuario del personal es fijo.');
    usuario = actor.id;
  } else {
    usuario =
      cuenta.correo && (usuarioIngresado == null || usuarioIngresado === '')
        ? null
        : nombreUsuario(usuarioIngresado, true);
    exigir(cuenta.correo || usuario === cuenta.usuario, 403, 'Este usuario es el único acceso a tu cuenta.');
  }
  const cambiar = datos.password !== undefined && datos.password !== '';
  if (cambiar || !cuenta.tienePassword) validarPassword(datos.password);
  exigir(cambiar || usuario !== cuenta.usuario, 400, 'No hay cambios para guardar.');
  return conLimite(db, 'editar:' + actor.id, ahora, async () => {
    const {
      rows: [antes],
    } = await db.query('SELECT password_hash FROM piloto.feria_cuentas WHERE cuenta_id=$1', [actor.id]);
    if (antes?.password_hash) {
      exigir(typeof datos.actual === 'string' && datos.actual.length <= 256, 401, denegado);
      await comprobarPassword(datos.actual, antes.password_hash);
    }
    const hash = cambiar ? await crearHash(datos.password) : antes?.password_hash;
    return guardar(db, async (tx) => {
      const a = await bloquearCuenta(tx, actor.id);
      const { rows } = await tx.query(
        'SELECT 1 FROM piloto.sesiones WHERE cuenta_id=$1 AND hash=$2 AND vence>$3 FOR UPDATE',
        [actor.id, digest(token), ahora],
      );
      exigir(rows.length && personal(a) === personal(actor), 401, 'La sesión venció. Volvé a ingresar.');
      if (personal(a) && !antes) {
        await tx.query('INSERT INTO piloto.feria_cuentas(cuenta_id,usuario,password_hash) VALUES($1,$2,$3)', [
          a.id,
          usuario,
          hash,
        ]);
      } else {
        const actualizado = await tx.query(
          `UPDATE piloto.feria_cuentas SET usuario=$2,password_hash=$3
           WHERE cuenta_id=$1 AND password_hash IS NOT DISTINCT FROM $4 RETURNING cuenta_id`,
          [a.id, usuario, hash, antes?.password_hash ?? null],
        );
        exigir(actualizado.rows.length, 409, 'Cambiaron los datos de acceso. Volvé a ingresar.');
      }
      await tx.query('DELETE FROM piloto.sesiones WHERE cuenta_id=$1', [a.id]);
      return nuevaSesion(tx, a.id, ahora);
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
