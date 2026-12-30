import { randomBytes } from 'node:crypto';
import { chmod, mkdir, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { digest } from '../server/accesos.mjs';
import { tarjetas, tarjetaInterna } from '../feria/piloto.mjs';
import { dominio, cuentasDePuestos } from './config.mjs';

export async function preparar(host, dest, puerto = '4188') {
  dominio(host);
  if (!dest || !/^[1-9]\d{3,4}$/.test(puerto) || Number(puerto) > 65535)
    throw Error('Indicá un directorio nuevo y un puerto local entre 1000 y 65535.');
  const dir = resolve(dest).replaceAll('\\', '/');
  if (!/^[a-zA-Z0-9._:/-]+$/.test(dir)) throw Error('Usá una ruta simple sin espacios.');
  // Fallar si ya existe. Las claves no se regeneran en cada despliegue.
  await mkdir(dir, { mode: 0o700 });
  await chmod(dir, 0o700);
  async function guardar(nombre, txt, mode = 0o600) {
    const path = join(dir, nombre);
    await writeFile(path, txt, { mode, flag: 'wx' });
    await chmod(path, mode);
  }
  const cuentas = cuentasDePuestos();
  // El directorio privado protege los archivos en el host. Compose monta solo
  // el archivo individual que corresponde al usuario de cada contenedor.
  for (const nombre of ['postgres_password', 'db_password', 'api_password'])
    await guardar(nombre, randomBytes(32).toString('hex') + '\n', 0o444);
  await guardar(
    'staff_hashes',
    JSON.stringify(Object.fromEntries(cuentas.map((a) => [a.id, digest(a.clave)]))),
    0o444,
  );
  await guardar('Accesos.html', tarjetas(cuentas, 'https://' + host, true));
  await guardar('Superadmin.html', tarjetaInterna(cuentas, 'https://' + host));
  await guardar(
    'feria.env',
    [
      'FERIA_DOMAIN=' + host,
      'FERIA_GOOGLE_CLIENT_ID=',
      'FERIA_SECRETS_DIR=' + dir,
      'FERIA_PORT=' + puerto,
      'FERIA_TLS=proxy',
      'PGDATABASE=tucliente',
      'BACKUP_RETENTION_DAYS=14',
      '',
    ].join('\n'),
  );
  return dir;
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const dir = await preparar(...process.argv.slice(2));
  console.log(
    'Configuración creada en ' +
      dir +
      '. Resguardá Accesos.html y Superadmin.html fuera del servidor. La segunda tarjeta es exclusiva de Seven Cats.',
  );
}
