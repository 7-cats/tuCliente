import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { resolve, sep, extname } from 'node:path';
import { crearApi } from './api.mjs';
import { abrirBase, dataDir } from './db.mjs';
import { cargarCuentas } from './accesos.mjs';

const root = resolve('dist-piloto');
const mime = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon' };
const host = process.env.HOST || '127.0.0.1';
const port = Number(process.env.PORT || 4174);
let db, api;
const server = createServer(async (req, res) => {
  try {
    if (!api) { res.writeHead(503); return res.end('Iniciando el piloto'); }
    const url = new URL(req.url, 'http://localhost');
    if (url.pathname.startsWith('/api/')) return await api(req, res, url);
    if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405); return res.end(); }
    const path = resolve(root, '.' + (url.pathname === '/' ? '/index.html' : decodeURIComponent(url.pathname)));
    if (!path.startsWith(root + sep) || !(await stat(path)).isFile()) throw new Error('Archivo inexistente');
    const body = await readFile(path);
    res.writeHead(200, { 'Content-Type': mime[extname(path)] || 'application/octet-stream', 'X-Content-Type-Options': 'nosniff' });
    res.end(req.method === 'HEAD' ? undefined : body);
  } catch { res.writeHead(404); res.end('No encontrado'); }
});
server.on('error', e => { console.error(e.message); process.exitCode = 1; });
server.listen(port, host, async () => {
  try {
    await stat(resolve(dataDir, 'cuentas.json')).catch(() => { throw new Error('Primero ejecutá npm run piloto:preparar para crear los accesos.'); });
    await stat(resolve(root, 'index.html'));
    db = await abrirBase();
    await cargarCuentas(db, dataDir);
    api = crearApi(db, { secure: process.env.PILOTO_HTTPS === '1' });
    console.log('tuCliente disponible en http://' + host + ':' + port);
  } catch (e) {
    console.error(e.message); server.close(); await db?.close(); process.exitCode = 1;
  }
});
for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, () => server.close(async () => { await db?.close(); }));
