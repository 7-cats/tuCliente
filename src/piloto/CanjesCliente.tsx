import { useState, type FormEvent } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { SELLO_CENTAVOS } from '../../shared/credito.mjs';
import { mensaje, nuevoToken, pedir, pesos, precioEnSellos, type Billetera, type Canje, type Oferta } from './api';
import { DetalleCanje, etiquetaEstado } from './DetalleCanje';

export function CanjesCliente({ datos, refrescar }: { datos: Billetera; refrescar: () => void }) {
  const [oferta, setOferta] = useState<Oferta | null>(null), [abierto, setAbierto] = useState(false);
  const [local, setLocal] = useState(''), [cantidad, setCantidad] = useState('1'), [id, setId] = useState('');
  const [error, setError] = useState(''), [aviso, setAviso] = useState(''), [ocupado, setOcupado] = useState(false);
  const disponibles = Math.floor(datos.saldo / datos.valorSello);
  const solicitudes = datos.canjes ?? [], pendientes = solicitudes.filter(c => c.estado === 'pendiente');
  const ultimo = solicitudes.find(c => c.id === id);
  const avisoActual = aviso && ultimo && ultimo.origen === 'cliente' && ultimo.estado !== 'pendiente' && !abierto
    ? 'Canje ' + etiquetaEstado[ultimo.estado].toLowerCase() + ' en ' + ultimo.local + '.' : aviso;
  const sellos = oferta?.sellos ?? Number(cantidad);
  function elegir(p: Oferta | null) {
    setOferta(p); setLocal(p?.localId ?? ''); setCantidad('1'); setId(nuevoToken()); setAbierto(true); setError(''); setAviso('');
  }
  async function autorizar(e: FormEvent) {
    e.preventDefault(); setOcupado(true); setError(''); setAviso('');
    try {
      const c = await pedir<Canje>('canjes', { id, localId: local, sellos, promoId: oferta?.id, revision: oferta?.revision });
      setAbierto(false); setAviso(c.estado === 'pendiente' ? 'Autorizaste el canje. Mostrá el código en el local.' : etiquetaEstado[c.estado]);
    } catch (e) { setError(mensaje(e)); }
    finally { setOcupado(false); refrescar(); }
  }
  async function resolver(c: Canje, accion: 'confirmar' | 'rechazar' | 'cancelar') {
    setOcupado(true); setError(''); setAviso('');
    if (!abierto) setId(c.id);
    try {
      const r = await pedir<Canje>('canjes/resolver', { id: c.id, accion });
      setAviso(r.estado === 'confirmado' ? 'Canje confirmado en ' + r.local + ' por ' + precioEnSellos(r.sellos) + '.' : 'Canje ' + etiquetaEstado[r.estado].toLowerCase() + '.');
    } catch (e) { setError(mensaje(e)); }
    finally { setOcupado(false); refrescar(); }
  }
  return <>
    <section className="tc-card" id="canjes-billetera"><h2>Canjear sellos</h2>
      {avisoActual && <p role="status" className="tc-success">{avisoActual}</p>}
      {error && <p role="alert" className="tc-error">{error}</p>}
      {pendientes.map(c => <article key={c.id} className="tc-solicitud">
        <h3>{c.origen === 'caja' ? 'El local pide tu aprobación' : 'Código para presentar en caja'}</h3>
        <DetalleCanje canje={c}/>
        {c.origen === 'caja' ? <div className="tc-actions">
          <button className="tc-primary" disabled={ocupado || datos.saldo < c.importe} onClick={() => resolver(c,'confirmar')}>Aprobar {precioEnSellos(c.sellos)}</button>
          <button className="tc-secondary" disabled={ocupado} onClick={() => resolver(c,'rechazar')}>Rechazar</button>
          {datos.saldo < c.importe && <small>Saldo insuficiente para aprobar.</small>}
        </div> : <>
          {c.codigo && <QRCodeSVG className="tc-qr-cliente" title="QR para que lo lea la caja" marginSize={4}
            size={196} level="M" value={'tucliente:canje:' + c.codigo}/>}
          <output className="tc-code">{c.codigo?.match(/.{1,4}/g)?.join(' ')}</output>
          <button className="tc-link" disabled={ocupado} onClick={() => resolver(c,'cancelar')}>Cancelar código</button></>}
      </article>)}
      {abierto ? <form onSubmit={autorizar}><fieldset disabled={ocupado}>
        <legend>{oferta?.titulo ?? 'Descuento en una compra'}</legend>
        {oferta ? <p>{oferta.local}{oferta.detalle && ' · ' + oferta.detalle}</p> :
          <><div><label htmlFor="canje-comercio">Comercio</label><select id="canje-comercio" value={local} onChange={e => setLocal(e.target.value)} required>
            <option value="">Elegí el comercio</option>{(datos.locales ?? []).map(l => <option key={l.id} value={l.id}>{l.nombre}</option>)}</select></div>
            <label>Sellos a usar<input type="number" min="1" max={disponibles} step="1" required value={cantidad} onChange={e => setCantidad(e.target.value)}/></label></>}
        <p>{precioEnSellos(sellos)} · {pesos(sellos * SELLO_CENTAVOS)} en sellos. Se descuentan cuando la caja confirma el código.</p>
        <button className="tc-primary" disabled={!local || !Number.isInteger(sellos) || sellos < 1 || sellos > disponibles}>Autorizar y obtener código</button>
        <button type="button" className="tc-link" onClick={() => setAbierto(false)}>Volver</button>
      </fieldset></form> : <button className="tc-secondary" disabled={!disponibles || ocupado} onClick={() => elegir(null)}>Usar sellos como descuento</button>}
      {solicitudes.some(c => c.estado !== 'pendiente') && <details className="tc-access"><summary>Últimos canjes</summary>
        <ul className="tc-offers">{solicitudes.filter(c => c.estado !== 'pendiente').map(c => <li key={c.id}>
          <DetalleCanje canje={c}/><small>{etiquetaEstado[c.estado]}</small></li>)}</ul></details>}
    </section>
    <section className="tc-card"><h2>Promociones por sellos</h2>
      {datos.promociones?.length ? <ul className="tc-offers">{datos.promociones.map(p => <li key={p.localId + '/' + p.id}>
        <small>{p.local}</small><strong>{p.titulo}</strong>{p.detalle && <p>{p.detalle}</p>}
        <div>{precioEnSellos(p.sellos)} · {disponibles >= p.sellos ? 'Tenés los sellos necesarios' :
          (p.sellos - disponibles === 1 ? 'Te falta ' : 'Te faltan ') + precioEnSellos(p.sellos - disponibles)}</div>
        {disponibles >= p.sellos && <button className="tc-link" disabled={ocupado} onClick={() => { elegir(p); document.getElementById('canjes-billetera')?.scrollIntoView({block:'start'}); }}>Canjear promoción</button>}
      </li>)}</ul> : <p>Los comercios todavía no publicaron promociones.</p>}
    </section>
  </>;
}
