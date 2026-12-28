import { Capacitor, CapacitorCookies, CapacitorHttp } from '@capacitor/core';

export const esMovil = Capacitor.isNativePlatform();
export const admiteRedLocal = import.meta.env.VITE_PILOTO_LAN === '1';
const servidorFijo = import.meta.env.VITE_PILOTO_API?.trim();
const almacenamiento = 'tucliente.servidor';

function esRedLocal(host: string) {
  if (host === 'localhost' || host === '[::1]' || host.endsWith('.local')) return true;
  if (!/^\d+\.\d+\.\d+\.\d+$/.test(host)) return false;
  const [a, b] = host.split('.').map(Number);
  return a === 127 || a === 10 || (a === 192 && b === 168) || (a === 172 && b >= 16 && b <= 31);
}

export function validarServidor(valor: string, permitirLan = admiteRedLocal) {
  let url: URL;
  try { url = new URL(valor.trim()); }
  catch { throw new Error('Ingresá la dirección completa del servidor, incluido https:// o http://.'); }
  if (url.username || url.password || url.pathname !== '/' || url.search || url.hash) {
    throw new Error('Usá solo la dirección del servidor y el puerto, sin credenciales ni rutas.');
  }
  if (url.protocol !== 'https:' && !(permitirLan && url.protocol === 'http:' && esRedLocal(url.hostname))) {
    throw new Error(permitirLan ? 'HTTP solo está disponible en la red privada de prueba.' : 'Usá una dirección HTTPS.');
  }
  return url.origin;
}

export function servidorPiloto() {
  if (!esMovil) return window.location.origin;
  if (servidorFijo) return validarServidor(servidorFijo, false);
  const guardado = localStorage.getItem(almacenamiento);
  if (!guardado) return '';
  try { return validarServidor(guardado); }
  catch { return ''; }
}

export const servidorEditable = esMovil && !servidorFijo;

export async function compartirCsv(nombre: string, contenido: string) {
  const { Directory, Encoding, Filesystem } = await import('@capacitor/filesystem');
  const { Share } = await import('@capacitor/share');
  const seguro = nombre.replace(/[^a-zA-Z0-9áéíóúüñÁÉÍÓÚÜÑ ._-]/g, '_').replace(/^\.+/, '');
  const { uri } = await Filesystem.writeFile({
    directory: Directory.Cache, path: 'extractos/' + seguro, recursive: true,
    data: contenido, encoding: Encoding.UTF8,
  });
  try {
    await Share.share({ files: [uri], dialogTitle: 'Compartir informe', title: seguro });
  } catch (error) {
    if (!(error instanceof Error && /cancel/i.test(error.message))) throw error;
  }
}

export async function cambiarServidor(valor: string) {
  if (!servidorEditable) return;
  const nuevo = validarServidor(valor);
  const anterior = servidorPiloto();
  if (nuevo === anterior) return;
  if (anterior) {
    // Aunque el equipo anterior esté sin conexión, nunca pasarle su sesión
    // al nuevo puerto del mismo host. Las cookies se comparten entre puertos.
    await fetchPiloto('salir', {}).catch(() => undefined);
  }
  await CapacitorCookies.clearAllCookies();
  localStorage.setItem(almacenamiento, nuevo);
  window.location.reload();
}

export async function fetchPiloto(path: string, data?: unknown): Promise<Response> {
  const ruta = '/api/' + path;
  if (!esMovil) {
    return fetch(ruta, data === undefined ? { cache: 'no-store' } : {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data),
    });
  }
  const base = servidorPiloto();
  if (!base) {
    return new Response(JSON.stringify({ error: 'Primero configurá el servidor del piloto.' }),
      { status: 400, headers: { 'Content-Type': 'application/json' } });
  }
  // Capacitor usa CookieManager en Android y URLSession en iOS. La cookie
  // HttpOnly se conserva en el dispositivo sin copiar la clave a localStorage.
  const resultado = await CapacitorHttp.request({
    url: base + ruta, method: data === undefined ? 'GET' : 'POST', data,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
    disableRedirects: true, connectTimeout: 10000, readTimeout: 20000,
  });
  const tipo = Object.entries(resultado.headers).find(([nombre]) => nombre.toLowerCase() === 'content-type')?.[1] || '';
  return new Response(JSON.stringify(resultado.data), {
    status: resultado.status, headers: { 'Content-Type': tipo },
  });
}
