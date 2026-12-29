// Sala de ensayo en memoria. No sirve archivos del equipo ni conecta con el piloto.
import { createServer } from 'node:http';
import { randomBytes } from 'node:crypto';
import { initial, change } from './modelo.mjs';
import { armar } from './armar.mjs';
const host = process.env.FERIA_HOST || '127.0.0.1',
  port = Number(process.env.FERIA_PORT || 4185);
const page = await armar(),
  path = '/feria-' + randomBytes(10).toString('hex') + '/';
let s = initial();
const server = createServer(async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader(
    'Content-Security-Policy',
    "default-src 'none'; connect-src 'self'; style-src 'unsafe-inline'; font-src data:; img-src data:; script-src 'unsafe-inline'; frame-ancestors 'none'",
  );
  if (req.method === 'GET' && req.url === path) {
    res.setHeader('Content-Type', 'text/html;charset=utf-8');
    return res.end(page);
  }
  if (req.url !== path + 'estado') {
    res.writeHead(404);
    return res.end();
  }
  res.setHeader('Content-Type', 'application/json;charset=utf-8');
  for (const q of s.queue) if (q.end <= Date.now()) s = change(s, { kind: 'expire', v: s.v, id: q.id });
  if (req.method === 'GET') return res.end(JSON.stringify(s));
  if (
    req.method !== 'POST' ||
    req.headers.origin !== 'http://' + req.headers.host ||
    req.headers['content-type'] !== 'application/json'
  ) {
    res.writeHead(403);
    return res.end('{}');
  }
  try {
    // El editor de beneficios puede adjuntar una foto de hasta 180 KiB en base64.
    const chunks = [];
    let bytes = 0;
    for await (const chunk of req) {
      bytes += chunk.length;
      if (bytes > 241 * 1024) throw Error('Solicitud demasiado larga.');
      chunks.push(chunk);
    }
    const action = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    if (bytes > 1024 && action.kind !== 'offer') throw Error('Solicitud demasiado larga.');
    s = change(s, action);
    res.end(JSON.stringify({ state: s }));
  } catch (e) {
    res.writeHead(409);
    res.end(JSON.stringify({ message: e.message, state: s }));
  }
});
server.listen(port, host, () => console.log('http://' + host + ':' + port + path));
