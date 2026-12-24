import { fetchPiloto } from './movil';

export type Cuenta = { nombre: string; dni: string | null; local: string | null; punto: number | null; rol: 'admin' | 'caja' | 'cliente'; gestionaPromociones: boolean };
export type Socio = { nombre: string; clienteId: string; terminacionDni: string };
export type Movimiento = { id: string; ticket: string; local: string; cliente: string; pagado: number; credito: number; acreditado: string };
export type Historial = { movimientos: Movimiento[] };
export type Beneficio = { id: string; titulo: string; detalle: string; sellos: number };
export type Promocion = Beneficio & { activa: boolean; revision: number };
export type Oferta = Beneficio & { local: string; localId: string; revision: number };
export type Local = {
  id: string; nombre: string; direccion: string; horarios: string; rubro: string;
  latitud: number | null; longitud: number | null;
};
export type Canje = {
  id: string; origen: 'caja' | 'cliente'; estado: 'pendiente' | 'confirmado' | 'rechazado' | 'cancelado' | 'vencido';
  local: string; cliente: string; titulo: string; detalle: string; sellos: number; importe: number; vence: string;
  ticket: string | null; total: number | null; codigo: string | null; esPromocion: boolean; puedeCancelar: boolean; devuelto: boolean;
};
export type Billetera = Historial & { saldo: number; valorSello: number; promociones: Oferta[]; locales: Local[]; canjes: Canje[] };

export class ErrorRespuesta extends Error {
  constructor(readonly status: number, mensaje: string) { super(mensaje); }
}

export function nuevoToken() {
  const bytes = crypto.getRandomValues(new Uint8Array(24));
  return btoa(String.fromCharCode(...bytes)).replaceAll('+', '-').replaceAll('/', '_');
}

export async function pedir<T>(path: string, data?: unknown): Promise<T> {
  let response: Response;
  try {
    response = await fetchPiloto(path, data);
  } catch {
    throw new Error('Se perdió la conexión. Volvé a intentar cuando tengas señal.');
  }
  if (response.status === 401 && path !== 'ingresar') window.dispatchEvent(new Event('piloto:salir'));
  if (!response.headers.get('content-type')?.includes('application/json')) throw new Error('El servidor no está disponible. Volvé a intentar.');
  const body = await response.json();
  if (!response.ok) throw new ErrorRespuesta(response.status, body.error || 'No se pudo completar la operación.');
  return body;
}

const moneda = new Intl.NumberFormat('es-AR', { style: 'currency', currency: 'ARS', maximumFractionDigits: 0 });
const conCentavos = new Intl.NumberFormat('es-AR', { style: 'currency', currency: 'ARS', minimumFractionDigits: 2 });
const fecha = new Intl.DateTimeFormat('es-AR', { dateStyle: 'short', timeStyle: 'short', timeZone: 'America/Argentina/Buenos_Aires' });
export const pesos = (centavos: number) => (centavos % 100 ? conCentavos : moneda).format(centavos / 100);
export const precioEnSellos = (cantidad: number) => cantidad + (cantidad === 1 ? ' sello' : ' sellos');
export const fechaCorta = (iso: string) => fecha.format(new Date(iso));
export const mensaje = (e: unknown) => e instanceof Error ? e.message : 'Ocurrió un error.';
export const horaCaja = () => new Date(Date.now() - 3 * 3_600_000).toISOString().slice(0, 19);
