import { createServer } from 'node:http';
import { readFile, rename, unlink, writeFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { QRCodeSVG } from 'qrcode.react';
import { abrirBase } from '../server/db.mjs';
import { crearApi } from '../server/api.mjs';

import { accesos, instalar, feria } from './backend.mjs';
import { crearGoogle } from './google.mjs';

export function servidor(
  db,
  html,
  {
    reloj,
    host,
    secure = false,
    google = crearGoogle({ clientId: process.env.FERIA_GOOGLE_CLIENT_ID }),
  } = {},
) {
  const api = crearApi(db, { reloj, feria, secure, google });
  return createServer((req, res) => {
    const fail = () => {
      res.writeHead(404);
      res.end();
    };
    if (html === null && req.method === 'GET' && ['/health/live', '/health/ready'].includes(req.url)) {
      res.setHeader('Cache-Control', 'no-store');
      res.setHeader('Content-Type', 'application/json');
      if (req.url === '/health/live') return res.end('{"ok":true}');
      let timer;
      const timeout = new Promise((_, reject) => {
        timer = setTimeout(() => reject(Error('timeout')), 2500);
      });
      return Promise.race([db.query('SELECT ed FROM piloto.feria_config WHERE unica'), timeout])
        .then(({ rows }) => {
          if (!rows.length) throw Error('sin feria');
          res.end('{"ok":true}');
        })
        .catch(() => {
          res.statusCode = 503;
          res.end('{"ok":false}');
        })
        .finally(() => clearTimeout(timer));
    }
    if (host && req.headers.host !== host) return fail();
    if (secure && req.method === 'POST' && req.headers.origin && req.headers.origin !== 'https://' + host) {
      res.writeHead(403, { 'Content-Type': 'application/json' });
      return res.end(JSON.stringify({ error: 'Origen no permitido.' }));
    }
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Cross-Origin-Opener-Policy', 'same-origin-allow-popups');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader(
      'Content-Security-Policy',
      "default-src 'none'; script-src 'unsafe-inline' https://accounts.google.com/gsi/client; style-src 'unsafe-inline' https://accounts.google.com/gsi/style; connect-src 'self' https://accounts.google.com/gsi/; frame-src https://accounts.google.com/gsi/; font-src data:; img-src 'self' data:; frame-ancestors 'none'; base-uri 'none'; form-action 'self'",
    );
    let url;
    try {
      url = new URL(req.url, 'http://localhost');
    } catch {
      return fail();
    }
    if (
      html === null &&
      ![
        '/api/ingresar',
        '/api/salir',
        '/api/sesion',
        '/api/feria',
        '/api/feria/foto',
        '/api/feria/cobros',
        '/api/feria/invitado',
        ...feria.rutasAcceso,
      ].includes(url.pathname)
    )
      return fail();
    if (url.pathname.startsWith('/api/')) return api(req, res, url);
    if (req.method !== 'GET' || url.pathname !== '/') return fail();
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
    res.end(html);
  });
}
export function tarjetas(usuarios, origin, redPublica = false) {
  const instrucciones = redPublica
    ? 'Cada QR es una credencial privada. Entregá únicamente el acceso que corresponde a cada persona. Al entrar, anotá tu usuario y creá tu contraseña en Mi cuenta. Así se desactiva la tarjeta. Los carteles públicos se generan desde Organización.'
    : 'Escaneá solo la tarjeta de tu rol desde la misma red. Cada QR da acceso a una cuenta. No compartas esta página ni la uses como cartel público.</p><p>Para empezar, abrí Mora, Caja 01 y Caja 02 en tres celulares. El personal puede crear su contraseña en Mi cuenta para reemplazar la tarjeta. Los carteles públicos están en Organización.';
  return plantilla(usuarios.filter((a) => a.id !== 'superadmin'), origin, instrucciones);
}
export function tarjetaInterna(usuarios, origin) {
  const internas = usuarios.filter((a) => a.id === 'superadmin' && a.admin && !a.local_id);
  if (internas.length !== 1) throw Error('Se necesita una cuenta interna de Seven Cats.');
  return plantilla(
    internas,
    origin,
    'Acceso interno de Seven Cats. Esta tarjeta permite consultar todos los puestos y gestionar sus planes. No la entregues a la feria. Al ingresar, creá la contraseña de superadmin en Mi cuenta. La tarjeta dejará de funcionar.',
  );
}
function plantilla(usuarios, origin, instrucciones) {
  return (
    '<!doctype html><meta charset="utf-8"><title>tuCliente · Accesos privados</title><style>body{font:16px system-ui;background:#f7f3ea;color:#163e36;margin:3vw}main{display:grid;grid-template-columns:repeat(auto-fit,minmax(268px,1fr));gap:16px}section{background:white;border-radius:18px;text-align:center;padding:18px;break-inside:avoid}a{color:inherit}code{display:block;font-size:12px}</style><h1>tuCliente · Ensayo privado</h1><p>' +
    instrucciones +
    '</p><main>' +
    usuarios
      .map((a) => {
        const link = origin + '/#acceso=' + a.clave;
        const qr = renderToStaticMarkup(createElement(QRCodeSVG, { size: 215, marginSize: 4, value: link }));
        return (
          '<section><b>' +
          a.rol +
          '</b><br>' +
          a.nombre +
          (a.dni ? ' · DNI ' + a.dni : '') +
          '<br><a href="' +
          link +
          '">' +
          qr +
          '</a><code>' +
          a.clave +
          '</code></section>'
        );
      })
      .join('') +
    '</main>'
  );
}
// Con el bloqueo local de abrirBase ya tomado, migrar una sola vez sin rotar las tarjetas previas.
export async function cuentasLocales(directorio) {
  const file = join(directorio, 'cuentas.json');
  let usuarios;
  try {
    usuarios = JSON.parse(await readFile(file, 'utf8'));
    if (usuarios.some((a) => a.id === 'superadmin')) return usuarios;
    usuarios.push(accesos().find((a) => a.id === 'superadmin'));
  } catch (e) {
    if (e.code !== 'ENOENT') throw Error('Revisá el archivo privado de cuentas de la feria.');
    usuarios = accesos();
  }
  const temporal = join(directorio, '.cuentas-' + randomUUID());
  await writeFile(temporal, JSON.stringify(usuarios), { flag: 'wx', mode: 0o600, flush: true });
  try {
    await rename(temporal, file);
  } catch (error) {
    await unlink(temporal);
    throw error;
  }
  return usuarios;
}
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const host = process.env.FERIA_HOST || '127.0.0.1',
    port = Number(process.env.FERIA_PORT || 4186);
  if (!/^(127\.0\.0\.1|192\.168\.\d+\.\d+|10\.\d+\.\d+\.\d+|172\.(1[6-9]|2\d|3[01])\.\d+\.\d+)$/.test(host))
    throw Error('Usá una IPv4 privada.');
  const directorio = fileURLToPath(new URL('../.tucliente-piloto/feria/', import.meta.url));
  const { armar } = await import('./armar.mjs');
  const html = await armar('Real.jsx');
  const db = await abrirBase({ url: '', directorio });
  const usuarios = await cuentasLocales(directorio);
  await instalar(db, usuarios);
  const origin = 'http://' + host + ':' + port;
  const app = servidor(db, html, { host: host + ':' + port });
  await new Promise((ok, fail) => app.once('error', fail).listen(port, host, ok));
  await writeFile(join(directorio, 'Accesos.html'), tarjetas(usuarios, origin), { mode: 0o600 });
  await writeFile(join(directorio, 'Superadmin.html'), tarjetaInterna(usuarios, origin), { mode: 0o600 });
  console.log('Feria de ensayo disponible en ' + origin);
  for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, () => app.close(() => db.close()));
}
