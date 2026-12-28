import { useState } from 'react';
import { compartirCsv, esMovil } from './movil';
import { mensaje } from './api';

export const montoCsv = (centavos: number) => (centavos / 100).toFixed(2).replace('.', ',');

export function DescargaCsv({ nombre, contenido, children }: {
  nombre: string; contenido: () => string; children: string;
}) {
  const [error, setError] = useState(''), [esperando, setEsperando] = useState(false);
  async function descargar() {
    setEsperando(true);
    setError('');
    try {
      const csv = '\uFEFF' + contenido();
      const archivo = nombre.replace(/[^\p{L}\p{N} ._-]/gu, '_') + '.csv';
      if (esMovil) await compartirCsv(archivo, csv);
      else {
        const enlace = document.createElement('a');
        enlace.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
        enlace.download = archivo;
        enlace.click();
        window.setTimeout(() => URL.revokeObjectURL(enlace.href),1000);
      }
    } catch (e) { setError(mensaje(e)); }
    finally { setEsperando(false); }
  }
  return <>
    <button className="tc-link" disabled={esperando} onClick={descargar}>{children}</button>
    {error && <p role="alert" className="tc-error">{error}</p>}
  </>;
}
