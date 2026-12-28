import { createHash, randomBytes } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { dataDir } from './db.mjs';
import { normalizarDni } from './dni.mjs';

export const digest = (value) => createHash('sha256').update(value).digest('hex');
export const nuevaClave = () => randomBytes(24).toString('base64url');

const ejemplo = {
  locales: [
    { id: 'bruma', nombre: 'Café Bruma', punto: 1, rubro: 'Cafetería', direccion: 'Gorriti 4800, Palermo', horarios: 'Lun a sáb de 8 a 20', latitud: -34.5901, longitud: -58.4301 },
    { id: 'ombu', nombre: 'Librería Ombú', punto: 1, rubro: 'Librería', direccion: 'Armenia 1800, Palermo', horarios: 'Lun a vie de 10 a 19', latitud: -34.5861, longitud: -58.4274 },
  ],
  cuentas: [
    { id: 'caja-bruma', nombre: 'Caja Bruma', local: 'bruma', gestionaPromociones: true },
    { id: 'caja-ombu', nombre: 'Caja Ombú', local: 'ombu', gestionaPromociones: true },
    { id: 'socia-luz', nombre: 'Luz Díaz', dni: '32123456' },
    { id: 'socio-leo', nombre: 'Leo Paz', dni: '32123457' },
  ],
};

export async function preparar(directorio, participantes = ejemplo) {
  const { locales, cuentas: altas } = participantes;
  if (!Array.isArray(locales) || !Array.isArray(altas)) throw new Error('El archivo debe incluir locales y cuentas.');
  const texto = v => typeof v === 'string' && v.trim() === v && v.length > 0 && v.length <= 100;
  const ids = new Set(), localesIds = new Set(), documentos = new Set();
  for (const l of locales) {
    if (!texto(l.id) || !texto(l.nombre) || localesIds.has(l.id) || !Number.isInteger(l.punto) || l.punto < 1 || l.punto > 99999) {
      throw new Error('Revisá el identificador, nombre y punto de venta de cada local.');
    }
    localesIds.add(l.id);
  }
  const cuentas = altas.map(({ id, nombre, dni: valor, local, gestionaPromociones }) => {
    const dni = normalizarDni(valor);
    if (!texto(id) || ids.has(id) || !texto(nombre) || (local ? !localesIds.has(local) || valor != null : !dni || documentos.has(dni))) {
      throw new Error('Cada cuenta requiere un identificador único, un nombre y un local válido o un DNI único.');
    }
    ids.add(id);
    if (dni) documentos.add(dni);
    return { id, nombre, dni, local, gestionaPromociones: Boolean(local) && gestionaPromociones === true, clave: nuevaClave() };
  });
  if (ids.has('admin')) throw new Error('El identificador admin está reservado para Seven Cats.');
  cuentas.push({ id: 'admin', admin: true, nombre: 'Seven Cats', clave: nuevaClave() });
  await mkdir(directorio, { recursive: true });
  const manifest = { locales, cuentas: cuentas.map(({ clave, ...cuenta }) => ({ ...cuenta, hash: digest(clave) })) };
  await writeFile(join(directorio, 'cuentas.json'), JSON.stringify(manifest), { flag: 'wx', mode: 0o600 });
  return cuentas;
}

export async function crearAdministrador(directorio) {
  const config = JSON.parse(await readFile(join(directorio, 'cuentas.json'), 'utf8'));
  if (config.cuentas.some(c => c.admin || c.id === 'admin')) throw new Error('Ya hay una cuenta o identificador de administración.');
  const clave = nuevaClave();
  const admin = { id: 'admin', admin: true, nombre: 'Seven Cats', hash: digest(clave) };
  await writeFile(join(directorio, 'admin.json'), JSON.stringify(admin), { flag: 'wx', mode: 0o600 });
  return clave;
}

export async function cargarCuentas(db, directorio) {
  const config = JSON.parse(await readFile(join(directorio, 'cuentas.json'), 'utf8'));
  const adicional = await readFile(join(directorio, 'admin.json'), 'utf8').catch(error => {
    if (error.code !== 'ENOENT') throw error;
  });
  if (adicional) config.cuentas.push(JSON.parse(adicional));
  for (const local of config.locales) {
    const modelo = ejemplo.locales.find(l => l.id === local.id && l.nombre === local.nombre);
    const ficha = { ...modelo, ...local };
    await db.query(`INSERT INTO piloto.locales AS actual (id,nombre,punto,rubro,direccion,horarios,latitud,longitud)
      VALUES($1,$2,$3,$4,$5,$6,$7,$8) ON CONFLICT(id) DO UPDATE SET rubro=excluded.rubro,direccion=excluded.direccion,
      horarios=excluded.horarios,latitud=excluded.latitud,longitud=excluded.longitud
      WHERE actual.revision=1 AND actual.direccion='' AND excluded.direccion<>''`,
    [local.id, local.nombre, local.punto, ficha.rubro ?? '', ficha.direccion ?? '', ficha.horarios ?? '', ficha.latitud ?? null, ficha.longitud ?? null]);
  }
  for (const c of config.cuentas) {
    const dni = normalizarDni(c.dni);
    if (c.dni != null && !dni) throw new Error('Revisá el DNI en la configuración de participantes.');
    const result = await db.query(`INSERT INTO piloto.cuentas AS actual (id,nombre,clave_hash,local_id,dni,gestiona_promociones,admin)
      VALUES($1,$2,$3,$4,$5,$6,$7) ON CONFLICT(id) DO UPDATE SET dni=coalesce(actual.dni, excluded.dni),
        gestiona_promociones=excluded.gestiona_promociones
      WHERE actual.admin=excluded.admin AND actual.clave_hash=excluded.clave_hash AND actual.local_id IS NOT DISTINCT FROM excluded.local_id
        AND (actual.dni IS NULL OR excluded.dni IS NULL OR actual.dni=excluded.dni) RETURNING id`,
      [c.id, c.nombre, c.hash, c.local || null, dni, Boolean(c.local) && c.gestionaPromociones === true, c.admin === true]);
    if (!result.rows.length) throw new Error('La configuración del participante no coincide con su cuenta existente.');
  }
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  try {
    const archivo = process.argv[2];
    const cuentas = archivo === '--admin'
      ? [{ nombre: 'Seven Cats', clave: await crearAdministrador(dataDir) }]
      : await preparar(dataDir, archivo ? JSON.parse(await readFile(archivo, 'utf8')) : undefined);
    console.log('Guardá estas claves privadas. Cada participante usa la suya para ingresar.');
    for (const c of cuentas) console.log([c.nombre, c.dni && 'DNI ' + c.dni, c.clave].filter(Boolean).join('  '));
  } catch (error) {
    console.error(error.code === 'EEXIST' ? 'El piloto ya tiene cuentas preparadas.' : error.message);
    process.exitCode = 1;
  }
}
