import { abrirBase } from '../server/db.mjs';
import { instalar } from '../feria/backend.mjs';
import { revisarCobros } from '../feria/cobros.mjs';
import { crearGoogle } from '../feria/google.mjs';
import { servidor } from '../feria/piloto.mjs';
import { leerConfiguracion } from './config.mjs';

async function iniciar() {
  // Validar también al recrear la API directamente con Compose, antes de migrar datos.
  let google;
  try {
    google = crearGoogle({ clientId: process.env.FERIA_GOOGLE_CLIENT_ID });
  } catch (error) {
    console.error('Revisá FERIA_GOOGLE_CLIENT_ID en feria.env. Indicá el ID web público o dejalo vacío.');
    throw error;
  }
  const { host, users, url } = await leerConfiguracion(process.env);
  const db = await abrirBase({ url });
  await instalar(db, users);
  const { rows } = await db.query(
    'SELECT id,clave_hash FROM piloto.cuentas WHERE admin OR local_id IS NOT NULL',
  );
  const hashes = new Map(rows.map((r) => [r.id, r.clave_hash]));
  if (hashes.size !== users.length || users.some((u) => hashes.get(u.id) !== u.clave_hash)) {
    console.error(
      'Los accesos de la feria no coinciden con esta base. Recuperá los archivos de configuración originales.',
    );
    process.exit(1);
  }
  await revisarCobros(db);
  let revision;
  const ciclos = setInterval(() => {
    if (revision) return;
    revision = revisarCobros(db)
      .catch((e) => console.error('No se pudo revisar el ciclo de membresías.', e.code || e.name))
      .finally(() => { revision = null; });
  }, 60000).unref();
  const app = servidor(db, null, { host, secure: true, google });
  const datos = { solicitudes: 0, errores5xx: 0, lentas: 0 };
  app.prependListener('request', (req, res) => {
    if (req.url.startsWith('/health/')) return;
    const start = Date.now();
    res.on('finish', () => {
      datos.solicitudes++;
      if (res.statusCode >= 500) datos.errores5xx++;
      if (Date.now() - start >= 2000) datos.lentas++;
    });
  });
  setInterval(() => {
    console.log(JSON.stringify({ evento: 'feria.60s', ...datos }));
    for (const k of Object.keys(datos)) datos[k] = 0;
  }, 60000).unref();
  await new Promise((ok, fail) => app.once('error', fail).listen(3000, '0.0.0.0', ok));
  console.log('API de feria disponible para ' + host);
  function stop() {
    clearInterval(ciclos);
    setTimeout(() => process.exit(1), 15000).unref();
    app.close(async () => {
      await revision;
      await db.close();
      process.exit(0);
    });
  }
  process.once('SIGTERM', stop);
  process.once('SIGINT', stop);
}
iniciar().catch((e) => {
  console.error('No se inició la API. Revisá configuración, accesos y PostgreSQL.', e.code || e.name);
  process.exit(1);
});
