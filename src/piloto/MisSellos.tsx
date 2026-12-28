import { useState } from 'react';
import { Seal } from '../components/Icon';
import { pesos } from './api';

const porPagina = 24;
export function MisSellos({ cantidad, valor, saldo }: { cantidad: number; valor: number; saldo: number }) {
  const [pagina, setPagina] = useState(0);
  const ultima = Math.max(0, Math.ceil(cantidad / porPagina) - 1);
  const actual = Math.min(pagina, ultima), primero = actual * porPagina;
  const fin = Math.min(primero + porPagina, cantidad);
  return <section className="tc-stampbook" aria-label="Mis sellos">
    <header><h2>Mis sellos</h2><span>{pesos(valor)} por sello</span></header>
    {cantidad > 0 ? <ul className="tc-stamps" aria-label="Sellos disponibles">
      {Array.from({ length: fin - primero }, (_, i) => <li key={primero + i}>
        <Seal size={57} ink={false} rotate={[-9, 5, -3][(primero + i) % 3]}/>
        <span className="tc-reader">Sello {primero + i + 1} de {pesos(valor)}</span>
      </li>)}
    </ul> : <p>Todavía no completaste tu primer sello.</p>}
    {ultima > 0 && <nav className="tc-stamp-pages" aria-label="Páginas de sellos">
      <button disabled={actual === 0} onClick={() => setPagina(actual - 1)}>Anterior</button>
      <span aria-live="polite">{primero + 1}–{fin} de {cantidad}</span>
      <button disabled={actual === ultima} onClick={() => setPagina(actual + 1)}>Siguiente</button>
    </nav>}
    <footer>Crédito acumulado <strong aria-live="polite">{pesos(saldo)}</strong></footer>
  </section>;
}
