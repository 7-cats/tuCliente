import { Icon } from '../components/Icon';
import { fechaCorta, pesos, type Movimiento } from './api';

export function Movimientos({ items, caja }: { items: Movimiento[]; caja?: boolean }) {
  return <section className="tc-card tc-history">
    <h2>{caja ? 'Últimas cargas de caja' : 'Últimos movimientos'}</h2>
    {items.length ? <ul>{items.map(m => <li key={m.id}>
      <span className="tc-icon"><Icon name={caja ? 'receipt' : 'store'} /></span>
      <div><strong>{caja ? m.cliente : m.local}</strong><small>{m.ticket}</small><small>{fechaCorta(m.acreditado)}</small></div>
      <b className="tc-amount">{m.credito > 0 ? '+' : ''}{pesos(m.credito)}</b>
    </li>)}</ul> : <p>{caja ? 'Las compras que acredites en esta caja aparecerán acá.' : 'Tu primera compra acreditada aparecerá acá.'}</p>}
  </section>;
}
