import { useEffect, useState, type FormEvent } from 'react';
import { calcularCredito, leerPesos } from '../../shared/credito.mjs';
import { LectorQr, leerImagen } from './LectorQr';
import { Icon } from '../components/Icon';
import { fechaCorta, mensaje, pedir, pesos, type Cuenta } from './api';

type Vista = { local: string; ticket: string; fecha: string; total: number; pagado: number; credito: number };
type Reclamo = {
  id: string; estado: 'pendiente' | 'acreditado' | 'rechazado'; local: string; cliente: string;
  documento: string; ticket: string; emitido: string; creado: string; pagado: number; total: number; motivo: string | null;
};
type Pendiente = { id: string; local: string; ticket: string; operacion: string; importe: number; vence: string };

function Escaner({ actualizar }: { actualizar: () => void }) {
  const [enlace, setEnlace] = useState(''), [vista, setVista] = useState<Vista | null>(null);
  const [ocupado, setOcupado] = useState(false), [error, setError] = useState(''), [aviso, setAviso] = useState('');
  async function leer(archivo?: File) {
    setError('');
    setAviso('');
    setOcupado(true);
    try {
      const valor = archivo ? await leerImagen(archivo) : enlace.trim();
      const token = valor.match(/^https?:\/\/[^\s#]+#\/qr\/([A-Za-z0-9_-]{32})$/)?.[1];
      if (token) { window.location.hash = '/qr/' + token; return; }
      setEnlace(valor);
      setVista(await pedir<Vista>('reclamos/leer',{ enlace: valor }));
    } catch(e) { setError(mensaje(e)); }
    finally { setOcupado(false); }
  }
  async function enviar(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const hora = new FormData(e.currentTarget).get('hora');
    setError('');
    setOcupado(true);
    try {
      await pedir('reclamos',{ enlace, hora, pagado:vista?.pagado });
      setAviso('Factura enviada. Cuando el comercio verifique el pago vas a ver el crédito en tu billetera.');
      setVista(null);
      setEnlace('');
      actualizar();
    } catch(e) { setError(mensaje(e)); }
    finally { setOcupado(false); }
  }
  return <section className="tc-card tr-escaner">
    {vista ? <form onSubmit={enviar}>
      <div><h2>{vista.local}</h2><p>{vista.ticket} · {vista.fecha.split('-').reverse().join('/')}</p></div>
      <p>Total {pesos(vista.total)} · Pago en dinero {pesos(vista.pagado)}</p>
      <label>Hora de emisión del ticket<input type="time" name="hora" required/></label>
      <div className="tc-preview">Crédito estimado<strong>{pesos(vista.credito)}</strong></div>
      <small>El local verifica la hora y cuánto pagaste en dinero antes de acreditarte la compra.</small>
      <button className="tc-primary" disabled={ocupado}>Enviar a revisión</button>
      <button className="tc-link" type="button" disabled={ocupado} onClick={() => { setVista(null); setEnlace(''); setError(''); }}>Volver</button>
    </form> : <>
      <h2>Leer un código QR</h2>
      <p>Usá el QR de caja para sumar o canjear. También podés reclamar una factura A, B o C en pesos hasta 24 horas después de la compra.</p>
      <LectorQr ocupado={ocupado} leer={leer}/>
      {ocupado && <p role="status">Procesando…</p>}
      <small>La foto se procesa en tu dispositivo.</small>
      <details className="tc-access"><summary>Pegar enlace del QR</summary>
        <form onSubmit={e => { e.preventDefault(); void leer(); }}>
          <label>Enlace del comprobante<input type="url" autoComplete="off" required value={enlace} onChange={e => setEnlace(e.target.value)}/></label>
          <button className="tc-secondary" disabled={ocupado}>Leer enlace</button>
        </form>
      </details>
    </>}
    {error && <p role="alert" className="tc-error">{error}</p>}
    {aviso && <p role="status" className="tc-success">{aviso}</p>}
  </section>;
}

function Revision({ reclamo: r, listo }: { reclamo: Reclamo; listo: (texto: string) => void }) {
  const [modo, setModo] = useState<'aprobar' | 'rechazar' | null>(null);
  const [importe, setImporte] = useState((r.pagado / 100).toFixed(2).replace('.',','));
  const [error, setError] = useState(''), [ocupada, setOcupada] = useState(false);
  const pagado = leerPesos(importe);
  const credito = pagado && pagado <= r.pagado ? calcularCredito(pagado).credito : 0;
  async function resolver(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const motivo = new FormData(e.currentTarget).get('motivo');
    setOcupada(true);
    setError('');
    try {
      await pedir('reclamos/resolver',{ id:r.id, accion:modo, pagado, motivo });
      listo(modo === 'aprobar' ? 'Crédito acreditado en la billetera.' : 'Reclamo rechazado. El cliente puede ver el motivo.');
    } catch (e) { setError(mensaje(e)); }
    finally { setOcupada(false); }
  }
  if (!modo) return <div className="tc-actions">
    <button className="tc-secondary" onClick={() => setModo('aprobar')}>Revisar pago</button>
    <button className="tc-link" onClick={() => setModo('rechazar')}>Rechazar</button>
  </div>;
  return <form onSubmit={resolver}>
    {modo === 'aprobar' ? <>
      <p>Verificá la factura, la hora de emisión y el cliente contra la venta de tu local.</p>
      <label>Importe pagado en dinero<input inputMode="decimal" value={importe} required onChange={e => setImporte(e.target.value)}/></label>
      {!credito && <small>Ingresá un pago mayor a cero y hasta {pesos(r.pagado)}.</small>}
    </> : <label>Motivo para el cliente<input name="motivo" required maxLength={160}/></label>}
    {error && <p className="tc-error" role="alert">{error}</p>}
    <div className="tc-actions">
      <button className="tc-primary" disabled={ocupada || (modo === 'aprobar' && !credito)}>
        {modo === 'aprobar' ? 'Acreditar ' + pesos(credito) : 'Confirmar rechazo'}
      </button>
      <button type="button" className="tc-link" disabled={ocupada} onClick={() => { setModo(null); setError(''); }}>Volver</button>
    </div>
  </form>;
}

export function Reclamos({ rol }: { rol: Cuenta['rol'] }) {
  const [lista, setLista] = useState<Reclamo[] | null>(null), [codigos, setCodigos] = useState<Pendiente[]>([]);
  const [error, setError] = useState(''), [aviso, setAviso] = useState(''), [recarga, setRecarga] = useState(0);
  const cliente = rol === 'cliente';
  const actualizar = () => setRecarga(n => n+1);
  useEffect(() => {
    let activo = true, cargando = false;
    async function cargar() {
      if (document.hidden || cargando) return;
      cargando = true;
      try {
        const [reclamos, qr] = await Promise.all([pedir<Reclamo[]>('reclamos'),
          rol === 'admin' ? pedir<{ codigos: Pendiente[] }>('admin/pendientes') : null]);
        if (activo) { setLista(reclamos); setCodigos(qr?.codigos ?? []); setError(''); }
      } catch(e) { if (activo) setError(mensaje(e)); }
      finally { cargando = false; }
    }
    void cargar();
    const intervalo = window.setInterval(cargar,12000);
    document.addEventListener('visibilitychange',cargar);
    return () => { activo = false; clearInterval(intervalo); document.removeEventListener('visibilitychange',cargar); };
  },[rol,recarga]);
  return <main className={'tc-main' + (cliente ? ' tc-wallet' : '')}>
    <div className="ta-head"><h1>{cliente ? 'Sumar con QR' : 'Reclamos'}</h1>
      <button className="tc-secondary" onClick={actualizar} aria-label="Actualizar reclamos"><Icon name="refresh"/></button>
    </div>
    {cliente && <Escaner actualizar={actualizar}/>}
    {aviso && <p className="tc-success" role="status">{aviso}</p>}
    {error && <p className="tc-error" role="alert">{error}</p>}
    <div className={rol === 'admin' ? 'tc-layout' : ''}>
      <section className="tc-card tr-registro"><h2>{cliente ? 'Mis facturas' : 'Facturas enviadas por clientes'}</h2>
        {!lista ? !error && <p role="status">Consultando facturas…</p> : !lista.length ?
          <p>Todavía no hay facturas para mostrar.</p> : lista.map(r => <article key={r.id}>
            <div className="ta-head"><strong>{r.local} · {r.ticket}</strong>
              <span className="tr-estado">{r.estado === 'pendiente' ? 'En revisión' : r.estado === 'acreditado' ? 'Acreditado' : 'Rechazado'}</span></div>
            {!cliente && <p>{r.cliente} · DNI terminado en {r.documento}</p>}
            <p>Total {pesos(r.total)} · Pago en dinero {pesos(r.pagado)}</p>
            <small>Emisión {fechaCorta(r.emitido)} · Solicitud {fechaCorta(r.creado)}</small>
            {r.motivo && <p>{r.motivo}</p>}
            {r.estado === 'pendiente' && rol === 'caja' && <Revision reclamo={r} listo={texto => { setAviso(texto); actualizar(); }}/>}
          </article>)}
      </section>
      {rol === 'admin' && <section className="tc-card tr-registro"><h2>QR de caja pendientes</h2>
        {!codigos.length && <p>Sin códigos pendientes.</p>}
        {codigos.map(q => <article key={q.id}><strong>{q.local} · {pesos(q.importe)}</strong>
          <p>{q.operacion === 'compra' ? 'Crédito' : 'Canje'} · {q.ticket}</p><small>Vence {fechaCorta(q.vence)}</small>
        </article>)}
      </section>}
    </div>
  </main>;
}
