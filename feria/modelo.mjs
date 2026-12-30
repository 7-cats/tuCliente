import { SELLO_CENTAVOS as S } from '../shared/credito.mjs';
export { S };
export const maxBeneficios = 20;
export const maxFotoBytes = 180 * 1024;
export const ladoFoto = 800;
export const base = [
  ['Tierra Roja', 'Cerámica', 'Taza de gres', 4],
  ['Nudo Sur', 'Textiles', 'Llavero tejido', 2],
  ['Lumbre', 'Velas', 'Vela de miel', 3],
  ['Monte Azul', 'Ilustración', 'Postal del lago', 1],
  ['La Colmena', 'Alimentos', 'Frasco de miel', 5],
  ['Hoja Viva', 'Botánica', 'Mini suculenta', 3],
  ['Trama', 'Textiles', 'Pulsera tejida', 2],
  ['Café del Río', 'Café', 'Café chico', 5],
  ['Alma de Barro', 'Cerámica', 'Cuenco esmaltado', 6],
  ['Bosque Nativo', 'Madera', 'Posavasos', 3],
  ['Papelito', 'Ilustración', 'Señalador', 1],
  ['La Espiga', 'Panadería', 'Dos medialunas', 4],
  ['Sol de Lana', 'Textiles', 'Pin de lana', 2],
  ['Candela', 'Velas', 'Velita aromática', 4],
  ['Flor de Sur', 'Botánica', 'Plantín', 3],
];
export const no = (i) => String(i + 1).padStart(2, '0');
export const peso = (n) =>
  (n < 0 ? '−$' : '$') +
  (Math.abs(n) / 100).toLocaleString('es-AR', {
    minimumFractionDigits: n % 100 ? 2 : 0,
    maximumFractionDigits: 2,
  });
export const monto = (paid, rate) => {
  if (!paid || !rate) return { aporte: 0, credito: 0, comision: 0 };
  // La tarifa pertenece al plan mensual. El porcentaje llega íntegro a la billetera.
  const credito = Math.round((paid * rate) / 100);
  return { aporte: credito, comision: 0, credito };
};
export function balance(s, id) {
  return s.tx.reduce((a, t) => a + (t.id === id ? t.credito - t.used : 0), 0);
}
export function stats(s, ed = s.ed) {
  const tx = s.tx.filter((t) => t.ed === ed),
    sum = (ls, k) => ls.reduce((a, t) => a + t[k], 0);
  const rows = s.shops.map((p, i) => {
    const list = tx.filter((t) => t.i === i),
      aporte = sum(list, 'aporte'),
      used = sum(list, 'used');
    return { ...p, i, visits: list.length, paid: sum(list, 'paid'), aporte, used, neto: aporte - used };
  });
  const ids = [...new Set(tx.map((t) => t.id))];
  return {
    rows,
    tx,
    paid: sum(tx, 'paid'),
    fee: sum(tx, 'comision'),
    used: sum(tx, 'used'),
    credito: sum(tx, 'credito'),
    aporte: sum(tx, 'aporte'),
    people: ids.length,
    cross: ids.filter((id) => new Set(tx.filter((t) => t.id === id).map((t) => t.i)).size > 1).length,
    repeat: ids.filter((id) => s.tx.some((t) => t.id === id && t.ed < ed)).length,
  };
}
function book(s, z, time) {
  const { id, i, price, n, promo } = z;
  const used = n * S,
    paid = price - used;
  s.tx.push({
    ed: s.ed,
    id,
    i,
    paid,
    used,
    price,
    earn: paid > 0 && s.rate > 0,
    promo,
    ...(promo && { offerId: z.offerId ?? 'feria' }),
    at: time,
    rate: s.rate,
    ...monto(paid, s.rate),
  });
}
export function initial() {
  const s = {
    v: 1,
    ed: 1,
    rate: 5,
    closed: false,
    shops: base.map(([name, type, title, cost]) => {
      const shop = { name, type, title, cost, active: true, offer: true, revision: 1 };
      return { ...shop, offers: catalogoInicial(shop) };
    }),
    people: ['Mora', 'Bruno', 'Paz', 'Sol', 'Lucas', 'Luz', 'Milo', 'Ana', 'Vera', 'Tati', 'Dani', 'Iris'],
    tx: [],
    queue: [],
    responses: {},
  };
  const buy = (id, i, p, n = 0) => book(s, { id, i, price: p * 100, n, promo: '' }, 0);
  for (let i = 1; i < 12; i++) buy(i, (i * 7) % 15, 12000 + i * 1500);
  for (let i = 1; i < 7; i++) buy(i, (i + 1) % 15, 4500 + 800 * i, 1);
  buy(0, 11, 12000);
  buy(0, 5, 28000);
  return s;
}
function ensure(ok, msg = 'La operación cambió. Revisá de nuevo.') {
  if (!ok) throw Error(msg);
}
const maxPrice = 999999999;
// Los ensayos guardados antes del catálogo tienen un solo beneficio por puesto.
export function catalogoInicial({ title, cost, offer, revision = 1 }) {
  return [{ id: 'feria', title, cost, offer, revision, photo: null }];
}
function beneficio(p, { offerId = 'feria', revision }) {
  const item = p.offers.find((o) => o.id === offerId);
  ensure(
    item && (item.revision === revision || (offerId === 'feria' && revision === undefined)),
    'El beneficio cambió. Revisá la selección.',
  );
  return item;
}
function fotoDemo(photo) {
  if (photo === null) return null;
  const error = 'Usá una foto JPEG de hasta 180 KB.';
  ensure(
    typeof photo === 'string' && photo.length <= (maxFotoBytes * 4) / 3 && photo.startsWith('/9j/'),
    error,
  );
  let bytes;
  try {
    bytes = atob(photo);
  } catch {
    throw Error(error);
  }
  ensure(bytes.endsWith('\xff\xd9'), error);
  return 'data:image/jpeg;base64,' + photo;
}
function checkSelection(s, id, item, n, price) {
  ensure(Number.isSafeInteger(price) && price > 0 && price <= maxPrice, 'Ingresá un importe válido.');
  ensure(Number.isSafeInteger(n) && n >= 0 && n <= Math.floor(price / S), 'Revisá los sellos y el importe.');
  ensure(n * S <= balance(s, id), 'No tenés suficientes sellos.');
  ensure(!item || (item.offer && n === item.cost), 'Revisá la promoción elegida.');
  ensure(n || s.rate > 0, 'Con el aporte en cero solo podés usar sellos.');
}
function word(txt) {
  ensure(typeof txt === 'string' && /^[\p{L} .'-]{2,32}$/u.test(txt.trim()), 'Usá de 2 a 32 letras.');
  return txt.trim();
}
export function change(src, a, now = Date.now()) {
  const s = structuredClone(src);
  ensure(a.v === s.v, 'Hay novedades en la feria. Revisá los datos y reintentá.');
  const { i, id } = a,
    p = s.shops[i],
    q = s.queue.find((x) => x.id === id);
  const shop = () => {
    ensure(Number.isInteger(i) && p?.active, 'Este puesto está en pausa.');
    p.offers ??= catalogoInicial(p);
  };
  const user = () => ensure(Number.isInteger(id) && s.people[id], 'Elegí un visitante.');
  const open = () => ensure(!s.closed, 'Esta edición ya cerró.');
  function remove(message) {
    s.queue = s.queue.filter((x) => x !== q);
    s.responses[id] = { i: q.i, message, at: now };
  }
  switch (a.kind) {
    case 'join': {
      open();
      shop();
      if (a.alias !== undefined) {
        const name = word(a.alias);
        ensure(s.people.length < 300, 'Reiniciá la simulación para seguir.');
        ensure(
          !s.people.some((v) => v.toLowerCase() === name.toLowerCase()),
          'Ese alias ya está en uso. Elegí otro.',
        );
        s.people.push(name);
      } else user();
      const uid = a.alias === undefined ? id : s.people.length - 1;
      ensure(!s.queue.some((x) => x.id === uid), 'Ya hay una operación en curso para esta persona.');
      const want = a.want === true;
      ensure(a.want === undefined || typeof a.want === 'boolean');
      ensure(want || a.offerId === undefined);
      const item = want && beneficio(p, a);
      const n = a.n === undefined ? (want ? item.cost : 0) : a.n;
      checkSelection(s, uid, item, n, maxPrice);
      s.queue.push({
        id: uid,
        i,
        stage: 'wait',
        end: now + 300000,
        want,
        n,
        ...(want && { offerId: item.id, revision: item.revision, promo: item.title }),
      });
      delete s.responses[uid];
      break;
    }
    case 'cancel':
      user();
      ensure(q);
      remove('Operación cancelada. Saldo sin cambios.');
      break;
    case 'expire':
      user();
      ensure(q && now >= q.end);
      remove('Venció el turno. Volvé a anunciarte.');
      break;
    case 'request': {
      open();
      shop();
      user();
      ensure(q && q.i === i && q.stage === 'wait' && now < q.end);
      const { n, want } = q;
      ensure(
        a.n === n && (a.promo === undefined ? !want : a.promo === want),
        'Revisá la elección del visitante.',
      );
      const price = a.price;
      const item = want && beneficio(p, q);
      if (want) ensure(beneficio(p, a) === item, 'Revisá el beneficio que eligió el visitante.');
      else ensure(a.offerId === undefined);
      checkSelection(s, id, item, n, price);
      ensure(!want || price === n * S, 'Revisá el importe de la promoción.');
      Object.assign(q, {
        price,
        promo: want ? item.title : '',
        earn: price > n * S && s.rate > 0,
        stage: 'approve',
        end: now + 300000,
      });
      break;
    }
    case 'approve': {
      open();
      shop();
      user();
      ensure(q && q.stage === 'approve' && q.i === i && now < q.end);
      const item = q.want && beneficio(p, q);
      if (a.offerId !== undefined) ensure(a.offerId === item.id);
      if (q.want && a.revision !== undefined) ensure(a.revision === item.revision);
      checkSelection(s, id, item, q.n, q.price);
      ensure(q.want ? q.promo === item.title && q.price === q.n * S : !q.promo);
      book(s, q, now);
      remove('Confirmado. A pagar en el puesto ' + peso(q.price - q.n * S) + '.');
      break;
    }
    case 'active':
      open();
      ensure(Number.isInteger(i) && p);
      ensure(!s.queue.some((x) => x.i === i), 'Finalizá los turnos de este puesto primero.');
      p.active = !p.active;
      break;
    case 'offer': {
      open();
      shop();
      ensure(!s.queue.some((x) => x.i === i), 'Finalizá los turnos de este puesto primero.');
      ensure(
        typeof a.title === 'string' && a.title.trim().length >= 2 && a.title.trim().length <= 32,
        'Usá de 2 a 32 caracteres.',
      );
      ensure(Number.isInteger(a.cost) && a.cost >= 1 && a.cost <= 50, 'Elegí entre 1 y 50 sellos.');
      ensure(typeof a.offer === 'boolean' && (a.create === undefined || typeof a.create === 'boolean'));
      const values = { title: a.title.trim(), cost: a.cost, offer: a.offer };
      if (a.create === true) {
        ensure(a.offerId === undefined);
        ensure(
          p.offers.length < maxBeneficios,
          'Podés tener hasta ' + maxBeneficios + ' beneficios por puesto.',
        );
        p.offers.push({ id: 'demo-' + s.v, ...values, revision: 1, photo: fotoDemo(a.photo ?? null) });
      } else {
        const item = beneficio(p, a);
        Object.assign(item, values);
        item.revision++;
        if (a.photo !== undefined) item.photo = fotoDemo(a.photo);
        if (item.id === 'feria') Object.assign(p, values, { revision: item.revision });
      }
      break;
    }
    case 'rate':
      open();
      ensure(!s.queue.length, 'Finalizá los turnos pendientes antes de cambiar el aporte.');
      ensure(Number.isInteger(a.rate) && a.rate >= 0 && a.rate <= 10);
      s.rate = a.rate;
      break;
    case 'close':
      open();
      ensure(!s.queue.length, 'Hay turnos pendientes. Confirmalos o cancelalos antes de cerrar.');
      s.closed = true;
      break;
    case 'next':
      ensure(s.closed);
      s.ed++;
      s.closed = false;
      s.responses = {};
      break;
    case 'reset':
      return { ...initial(), v: s.v + 1 };
    default:
      throw Error('Acción desconocida.');
  }
  s.v++;
  return s;
}
