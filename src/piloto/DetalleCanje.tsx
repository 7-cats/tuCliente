import { fechaCorta, pesos, precioEnSellos, type Canje } from './api';

export function DetalleCanje({ canje, caja = false }: { canje: Canje; caja?: boolean }) {
  return <div className="tc-canje-detalle">
    <small>{caja ? canje.cliente : canje.local}</small><strong>{canje.titulo}</strong>
    <p>{precioEnSellos(canje.sellos)} · {pesos(canje.importe)} en sellos</p>
    {canje.detalle && <p>{canje.detalle}</p>}
    {canje.ticket && <small>{canje.ticket}{canje.total !== null && ' · Total de la venta ' + pesos(canje.total)}</small>}
    {canje.estado === 'pendiente' && <small>Vence {fechaCorta(canje.vence)}</small>}
    {canje.devuelto && <strong>Sellos devueltos</strong>}
  </div>;
}
export const etiquetaEstado = { pendiente: 'Pendiente', confirmado: 'Confirmado', rechazado: 'Rechazado', cancelado: 'Cancelado', vencido: 'Vencido' };
