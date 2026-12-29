import { test } from 'node:test';
import assert from 'node:assert/strict';
import sharp from 'sharp';
import { abrirBase } from '../db.mjs';
import { servidor } from '../../feria/piloto.mjs';
import { instalar, accesos } from '../../feria/backend.mjs';

test('Feria · las fotos se validan, se versionan y se entregan solo a quien ve el beneficio', async (t) => {
  const db = await abrirBase({ memoria: true });
  const app = servidor(db, null);
  t.after(async () => {
    app.close();
    await db.close();
  });
  const usuarios = accesos();
  await instalar(db, usuarios);
  await new Promise((ok) => app.listen(0, '127.0.0.1', ok));
  const url = 'http://127.0.0.1:' + app.address().port;
  const cookies = new Map();
  async function pedir(rol, body, status = 200, path = '/api/feria', headers = {}) {
    const res = await fetch(url + path, {
      method: body ? 'POST' : 'GET',
      headers: { 'Content-Type': 'application/json', cookie: cookies.get(rol) || '', ...headers },
      body: body && JSON.stringify({ ed: 1, ...body }),
    });
    const cookie = res.headers.get('set-cookie');
    if (cookie) cookies.set(rol, cookie.split(';')[0]);
    assert.equal(res.status, status, rol + ' ' + path + ' ' + res.status);
    return res;
  }
  for (const id of ['p01r', 'p02r', 'p01c'])
    await pedir(id, { clave: usuarios.find((u) => u.id === id).clave }, 200, '/api/ingresar');
  await pedir('visita', {}, 200, '/api/feria/invitado');
  const beneficios = async (rol) => (await (await pedir(rol)).json()).shops[0].offers;
  const raw = { width: 300, height: 300, channels: 3 };
  const pixeles = Buffer.alloc(raw.width * raw.height * raw.channels);
  for (let i = 0; i < pixeles.length; i++) pixeles[i] = i * 7;
  const entrada = await sharp(pixeles, { raw }).withExif({ IFD0: { Artist: 'Prueba' } }).jpeg().toBuffer();
  const photo = entrada.toString('base64');
  assert.ok(entrada.length > 8192 && (await sharp(entrada).metadata()).exif);
  const alta = { kind: 'offer', create: true, i: 0, title: 'Cuenco', cost: 2, offer: true, photo };
  await pedir('p01c', alta, 413);
  await pedir('visita', alta, 413);
  await pedir('p02r', alta, 403);
  await pedir('p01r', { ...alta, kind: 'request' }, 413);
  await pedir('p01r', { ...alta, extra: 'X'.repeat(8300) }, 413);
  await pedir('p01r', { ...alta, photo: Buffer.alloc(180 * 1024 + 1).toString('base64') }, 413);
  const grande = await sharp({ create: { width: 801, height: 20, channels: 3, background: 'red' } })
    .jpeg().toBuffer();
  for (const invalida of ['<svg/>', 'data:image/jpeg;base64,' + photo, photo.slice(0, 600), grande.toString('base64')])
    await pedir('p01r', { ...alta, photo: invalida }, 400);
  assert.equal((await beneficios('p01r')).length, 1);

  await pedir('p01r', alta);
  const [primero, nuevo] = await beneficios('visita');
  assert.equal(primero.photo, null);
  assert.ok(nuevo.photo.startsWith('/api/feria/foto?') && nuevo.photo.length < 200);
  await pedir('sin sesión', null, 401, nuevo.photo);
  await pedir('visita', null, 404, nuevo.photo.replace('p01', 'p02'));
  const foto = await pedir('visita', null, 200, nuevo.photo);
  assert.equal(foto.headers.get('content-type'), 'image/jpeg');
  assert.equal(foto.headers.get('cache-control'), 'private, no-cache');
  const meta = await sharp(Buffer.from(await foto.arrayBuffer())).metadata();
  assert.equal(meta.width, raw.width);
  assert.equal(meta.exif, undefined);
  const condicional = { 'If-None-Match': foto.headers.get('etag') };
  await pedir('visita', null, 304, nuevo.photo, condicional);

  const editar = { kind: 'offer', i: 0, title: 'Cuenco', cost: 3, offer: true, offerId: nuevo.id };
  await pedir('p01r', { ...editar, revision: 1, offer: false });
  await pedir('visita', null, 404, nuevo.photo, condicional);
  await pedir('p02r', null, 404, nuevo.photo);
  await pedir('p01r', null, 200, nuevo.photo);
  assert.equal((await beneficios('p01r'))[1].photo, nuevo.photo);
  await pedir('p01r', { ...editar, revision: 2, photo });
  const reemplazo = (await beneficios('visita'))[1].photo;
  assert.notEqual(reemplazo, nuevo.photo);
  await pedir('visita', null, 404, nuevo.photo);
  await pedir('visita', null, 200, reemplazo);
  await pedir('p01r', { ...editar, revision: 3, photo: null });
  assert.equal((await beneficios('visita'))[1].photo, null);
  await pedir('p01r', null, 404, reemplazo);
  assert.equal((await db.query('SELECT * FROM piloto.feria_fotos')).rows.length, 0);
});
