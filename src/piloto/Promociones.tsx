import { useEffect, useState, type FormEvent } from 'react';
import { ErrorRespuesta, mensaje, nuevoToken, pedir, precioEnSellos, type Promocion } from './api';

export function Promociones({ local, localId }: { local: string; localId?: string }) {
  const ruta = localId ? 'promociones?local=' + encodeURIComponent(localId) : 'promociones';
  const [lista, setLista] = useState<Promocion[] | null>(null);
  const [edicion, setEdicion] = useState<Promocion | null>(null);
  const [guardando, setGuardando] = useState(false), [recarga, setRecarga] = useState(0);
  const [error, setError] = useState(''), [aviso, setAviso] = useState('');
  useEffect(() => {
    let vigente = true;
    pedir<Promocion[]>(ruta).then(p => { if (vigente) setLista(p); })
      .catch(e => { if (vigente) setError(mensaje(e)); });
    return () => { vigente = false; };
  }, [recarga,ruta]);
  function editar(p: Promocion) {
    setError(''); setAviso(''); setEdicion(p);
  }
  async function guardar(e: FormEvent) {
    e.preventDefault(); if (!edicion || guardando) return;
    setGuardando(true); setError('');
    try {
      const p = await pedir<Promocion>(ruta, edicion);
      setLista(prev => [...(prev || []).filter(item => item.id !== p.id), p].sort((a, b) => a.titulo.localeCompare(b.titulo, 'es')));
      setEdicion(null); setAviso(p.activa ? 'Promoción publicada en las billeteras.' : 'Promoción guardada como pausada.');
    } catch (e) {
      setError(mensaje(e));
      if (e instanceof ErrorRespuesta && e.status === 409) { setEdicion(null); setRecarga(n => n + 1); }
    } finally { setGuardando(false); }
  }
  return <main className="tc-main">
    <p className="tc-label">{local}</p><h1>Promociones del local</h1>
    {aviso && <p role="status" className="tc-success">{aviso}</p>}
    {error && <p role="alert" className="tc-error">{error} {!edicion && <button className="tc-link" onClick={() => { setError(''); setRecarga(n => n + 1); }}>Actualizar lista</button>}</p>}
    <div className="tc-layout"><section className="tc-card">
      {edicion ? <form onSubmit={guardar}><fieldset className="tc-promo-form" disabled={guardando}>
        <legend>{edicion.revision ? 'Editar promoción' : 'Nueva promoción'}</legend>
        <label>Beneficio<input autoFocus required maxLength={80} placeholder="Ej. Café con dos medialunas" value={edicion.titulo} onChange={e => setEdicion({ ...edicion, titulo: e.target.value })}/></label>
        <label>Precio en sellos<input type="number" inputMode="numeric" min="1" max="2147483647" step="1" required
          value={edicion.sellos || ''} onChange={e => setEdicion({ ...edicion, sellos: Number(e.target.value) })}/></label>
        <label>Condiciones (opcional)<input maxLength={300} value={edicion.detalle} onChange={e => setEdicion({ ...edicion, detalle: e.target.value })}/></label>
        <label>Estado<select value={edicion.activa ? 'publicada' : 'pausada'} onChange={e => setEdicion({ ...edicion, activa: e.target.value === 'publicada' })}>
          <option value="publicada">Publicada en las billeteras</option><option value="pausada">Pausada</option></select></label>
        <button className="tc-primary">{guardando ? 'Guardando…' : 'Guardar promoción'}</button>
        <button type="button" className="tc-link" onClick={() => setEdicion(null)}>Cancelar</button>
      </fieldset></form> : <>
        <h2>Beneficios por sellos</h2>
        <button className="tc-primary" disabled={!lista} onClick={() => editar({ id: nuevoToken(), titulo: '', detalle: '', sellos: 1, activa: true, revision: 0 })}>Crear promoción</button>
      </>}
    </section><section className="tc-card"><h2>Tus promociones</h2>
      {lista === null ? <p>Cargando promociones…</p> : !lista.length ? <p>Todavía no cargaste promociones.</p> :
        <ul className="tc-offers">{lista.map(p => <li key={p.id}><strong>{p.titulo}</strong>
          <small>{precioEnSellos(p.sellos)} · {p.activa ? 'Publicada' : 'Pausada'}</small>
          <button className="tc-link" disabled={guardando} onClick={() => editar(p)}>Editar <span className="tc-reader">{p.titulo}</span></button>
        </li>)}</ul>}
    </section></div>
  </main>;
}
