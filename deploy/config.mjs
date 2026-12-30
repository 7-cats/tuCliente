import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { accesos } from '../feria/backend.mjs';

export function dominio(host) {
  if (!/^(?=.{1,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/.test(host ?? ''))
    throw Error('FERIA_DOMAIN debe ser un dominio en minúsculas, sin protocolo, puerto ni ruta.');
  return host;
}
export function nombreBase(db) {
  if (!/^(?:tucliente|tc_restore_[a-z0-9_]{1,48})$/.test(db ?? '')) throw Error('Base de la feria inválida.');
  return db;
}
export function cuentasDePuestos() {
  return accesos().filter((a) => a.admin || a.local_id);
}
export async function leerConfiguracion(env, dir = '/run/secrets') {
  const host = dominio(env.FERIA_DOMAIN),
    database = nombreBase(env.PGDATABASE);
  const password = (await readFile(join(dir, 'api_password'), 'utf8')).trim();
  if (!/^[a-f0-9]{64}$/.test(password)) throw Error('Credencial de PostgreSQL inválida.');
  const hashes = JSON.parse(await readFile(join(dir, 'staff_hashes'), 'utf8'));
  // Los 31 accesos existentes siguen funcionando antes de que Seven Cats dé de alta su propia cuenta.
  const users = cuentasDePuestos()
    .filter((a) => a.id !== 'superadmin' || Object.hasOwn(hashes, a.id))
    .map(({ clave, ...a }) => {
      const hash = hashes[a.id];
      if (typeof hash !== 'string' || !/^[a-f0-9]{64}$/.test(hash)) throw Error('Falta el acceso de ' + a.id);
      return { ...a, clave_hash: hash };
    });
  if (new Set(users.map((a) => a.clave_hash)).size !== users.length) throw Error('Accesos repetidos.');
  return { host, users, url: 'postgresql://tucliente_api:' + password + '@db:5432/' + database };
}
