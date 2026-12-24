import { useEffect, useState, type FormEvent } from 'react';
import { leerPesos, SELLO_CENTAVOS } from '../../shared/credito.mjs';
import { mensaje, nuevoToken, pedir, pesos, precioEnSellos, type Canje, type Cuenta, type Promocion, type Socio } from './api';
import { DetalleCanje, etiquetaEstado } from './DetalleCanje';
import { LectorQr, leerImagen } from './LectorQr';

type Panel = { promociones: Promocion[]; canjes: Canje[] };
const ticketVacio = { tipo: 'Ticket', numero: '', total: '' };
type Ticket = typeof ticketVacio;
function DatosTicket({ valor, cambiar, descuento }: { valor: Ticket; cambiar: (v: Ticket) => void; descuento: boolean }) {
  return <>
    <div className="tc-pair"><label>Comprobante<select value={valor.tipo} onChange={e => cambiar({ ...valor,tipo:e.target.value })}>
      {['Ticket','Factura A','Factura B','Factura C'].map(t => <option key={t}>{t}</option>)}</select></label>
      <label>Número del ticket<input required pattern="[0-9]{1,8}" inputMode="numeric" maxLength={8} value={valor.numero} onChange={e => cambiar({ ...valor,numero:e.target.value })}/></label></div>
    {descuento && <label>Total antes del descuento<input required inputMode="decimal" placeholder="Ej. 6.000" value={valor.total} onChange={e => cambiar({ ...valor,total:e.target.value })}/></label>}
  </>;
}
const referencia = (t: Ticket) => ({ tipo:t.tipo, numero:Number(t.numero), total:leerPesos(t.total) });

export function CanjesCaja({ cuenta }: { cuenta: Cuenta }) {
  const [datos,setDatos] = useState<Panel>({ promociones:[],canjes:[] }), [recarga,setRecarga] = useState(0);
  const [modo,setModo] = useState<'dni'|'codigo'>('dni');
  const [dni,setDni] = useState(''), [cliente,setCliente] = useState<Socio|null>(null);
  const [promo,setPromo] = useState(''), [cantidad,setCantidad] = useState('1'), [intento,setIntento] = useState(nuevoToken);
  const [codigo,setCodigo] = useState(''), [vista,setVista] = useState<Canje|null>(null);
  const [ticket,setTicket] = useState(ticketVacio);
  const [ocupado,setOcupado] = useState(false), [error,setError] = useState(''), [aviso,setAviso] = useState(''), [errorLista,setErrorLista] = useState('');
  const [enviado, setEnviado] = useState('');
  const seguimiento = datos.canjes.find(c => c.id === enviado);
  const avisoActual = seguimiento && seguimiento.estado !== 'pendiente'
    ? 'Canje ' + etiquetaEstado[seguimiento.estado].toLowerCase() + ' · ' + seguimiento.cliente + ' · ' + precioEnSellos(seguimiento.sellos) : aviso;
  const oferta = datos.promociones.find(p => p.id === promo);
  const sellos = oferta?.sellos ?? Number(cantidad);
  useEffect(() => {
    let vigente = true, cargando = false;
    async function actualizar() {
      if (document.hidden || cargando) return;
      cargando = true;
      try { const d=await pedir<Panel>('canjes/caja'); if(vigente){ setDatos(d); setErrorLista(''); } }
      catch(e){ if(vigente) setErrorLista(mensaje(e)); } finally { cargando=false; }
    }
    void actualizar(); const timer=window.setInterval(actualizar,3000);
    document.addEventListener('visibilitychange',actualizar);
    return () => { vigente=false; window.clearInterval(timer); document.removeEventListener('visibilitychange',actualizar); };
  },[recarga]);
  function limpiar() {
    setDni(''); setCliente(null); setCodigo(''); setVista(null); setTicket(ticketVacio); setPromo(''); setCantidad('1'); setIntento(nuevoToken());
  }
  async function ejecutar(operacion: () => Promise<void>) {
    setOcupado(true); setError(''); setAviso(''); setEnviado('');
    try { await operacion(); } catch(e) { setError(mensaje(e)); }
    finally { setOcupado(false); setRecarga(n=>n+1); }
  }
  function buscar(e: FormEvent) {
    e.preventDefault(); void ejecutar(async () => {
      if (modo === 'dni') setCliente(await pedir<Socio>('socio',{dni}));
      else setVista(await pedir<Canje>('canjes/codigo',{codigo}));
    });
  }
  function escanear(foto: File) {
    void ejecutar(async () => {
      const valor = await leerImagen(foto);
      const autorizado = valor.match(/^tucliente:canje:([A-F0-9]{12})$/)?.[1];
      if (!autorizado) throw new Error('Pedile al cliente el QR del canje que autorizó en su billetera.');
      setCodigo(autorizado);
      setVista(await pedir<Canje>('canjes/codigo',{ codigo:autorizado }));
    });
  }
  function confirmar(e: FormEvent) {
    e.preventDefault(); void ejecutar(async () => {
      if (modo === 'dni') {
        const c = await pedir<Canje>('canjes',{ id:intento,dni,sellos,promoId:oferta?.id,revision:oferta?.revision,...referencia(ticket) });
        setEnviado(c.id);
        setAviso(c.estado === 'pendiente' ? 'Solicitud enviada a la billetera de ' + c.cliente + '. Esperá su aprobación antes de aplicar el canje.' : etiquetaEstado[c.estado]);
      } else if (vista) {
        const c = await pedir<Canje>('canjes/resolver',{ id:vista.id, accion:'confirmar', codigo, ...referencia(ticket) });
        setAviso('Canje confirmado · ' + c.cliente + ' · ' + precioEnSellos(c.sellos));
      }
      limpiar();
    });
  }
  return <main className="tc-main"><p className="tc-label">{cuenta.local} · Punto de venta {cuenta.punto}</p><h1>Canjes en caja</h1>
    {avisoActual && <p role="status" className="tc-success">{avisoActual}</p>}
    <div className="tc-layout"><section className="tc-card"><h2>Cobrar con sellos</h2>
      <div className="tc-actions">{(['dni','codigo'] as const).map(m=><button key={m} disabled={ocupado} className={modo===m?'tc-primary':'tc-secondary'}
        aria-pressed={modo===m} onClick={()=>{ if(m!==modo){ limpiar(); setModo(m); setError(''); setAviso(''); } }}>{m==='dni'?'Pedir por DNI':'Recibir código'}</button>)}</div>
      {error && <p role="alert" className="tc-error">{error}</p>}
      {modo === 'codigo' && !vista && <LectorQr ocupado={ocupado} leer={escanear}/>}
      {!cliente && !vista ? <form onSubmit={buscar}><fieldset disabled={ocupado}>
        {modo==='dni' ? <label>DNI del cliente<input required value={dni} inputMode="numeric" maxLength={12} placeholder="Ej. 32123456" onChange={e=>setDni(e.target.value)}/></label> :
          <label>Código de la billetera<input autoComplete="off" required maxLength={20} value={codigo} onChange={e=>setCodigo(e.target.value)}/></label>}
        <button className="tc-secondary">{modo==='dni'?'Buscar cliente':'Verificar código'}</button></fieldset></form> :
        <form onSubmit={confirmar}><fieldset disabled={ocupado}>
          {cliente && <><div className="tc-member"><div><strong>{cliente.nombre}</strong><small>DNI terminado en {cliente.terminacionDni}</small></div></div>
            <label>Beneficio<select value={promo} onChange={e=>setPromo(e.target.value)}><option value="">Descuento en la compra</option>
              {datos.promociones.map(p=><option key={p.id} value={p.id}>{p.titulo} · {precioEnSellos(p.sellos)}</option>)}</select></label>
            {!promo && <label>Sellos a cobrar<input type="number" min="1" step="1" required value={cantidad} onChange={e=>setCantidad(e.target.value)}/></label>}
            <p>{oferta?.detalle} {precioEnSellos(sellos)} · {pesos(sellos*SELLO_CENTAVOS)} en sellos</p></>}
          {vista && <><DetalleCanje canje={vista} caja/><strong>{etiquetaEstado[vista.estado]}</strong></>}
          {(!vista || vista.estado==='pendiente') && <><DatosTicket valor={ticket} cambiar={setTicket} descuento={vista ? !vista.esPromocion : !promo}/>
            <button className="tc-primary" disabled={Boolean(promo && !oferta)}>{cliente?'Solicitar aprobación':'Confirmar canje'}</button></>}
          <button type="button" className="tc-link" onClick={limpiar}>Volver</button>
        </fieldset></form>}
    </section><section className="tc-card"><h2>Canjes del local</h2>
      {errorLista && <p role="alert">{errorLista}</p>}
      {!datos.canjes.length && <p>Acá vas a ver las solicitudes y los canjes confirmados.</p>}
      <ul className="tc-offers">{datos.canjes.map(c=><li key={c.id}><DetalleCanje canje={c} caja/>
        <b>{c.estado === 'pendiente' ? 'Esperando aprobación' : etiquetaEstado[c.estado]}</b>
        {c.estado==='confirmado' && !c.devuelto && <small>{pesos(c.importe)} a favor del local</small>}
        {c.puedeCancelar && <button className="tc-link" disabled={ocupado} onClick={()=>void ejecutar(async()=>{
          await pedir('canjes/resolver',{id:c.id,accion:'cancelar'}); setAviso('Solicitud cancelada.');
        })}>Cancelar solicitud</button>}
      </li>)}</ul></section></div></main>;
}
