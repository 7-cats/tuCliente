import { useEffect, useRef, useState, type FormEvent } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { calcularCredito, leerPesos, SELLO_CENTAVOS } from '../../shared/credito.mjs';
import { Icon } from '../components/Icon';
import { fechaCorta, horaCaja, mensaje, nuevoToken, pedir, pesos, precioEnSellos, type Cuenta, type Promocion } from './api';
import './qr.css';
import { servidorPiloto } from './movil';

type Operacion = 'compra' | 'canje';
type Codigo = {
  id: string; local: string; operacion: Operacion; ticket: string; importe: number;
  creado: string; vence: string; estado: 'pendiente' | 'confirmado' | 'rechazado' | 'cancelado' | 'vencido' | 'usado' | 'inactivo';
  titulo: string; detalle: string; sellos: number | null; emitido: string | null; pagado: number | null;
  total: number | null; devuelto: boolean;
};
type CodigoCaja = Codigo & { token: string; cliente: string | null };

function estado(q: Codigo) {
  const compra = q.operacion === 'compra';
  if (q.devuelto) return 'Sellos devueltos';
  switch (q.estado) {
    case 'pendiente': return 'Pendiente';
    case 'confirmado': return compra ? 'Crédito acreditado' : 'Canje confirmado';
    case 'rechazado': return 'Canje rechazado';
    case 'cancelado': return 'QR cancelado';
    case 'vencido': return 'QR vencido';
    case 'usado': return compra ? 'Ticket ya acreditado en caja' : 'Ticket ya canjeado en caja';
    case 'inactivo': return 'Operación no disponible';
  }
}

function Resumen({ codigo: q }: { codigo: Codigo }) {
  return <div className="tc-qr-resumen">
    <small>{q.ticket}</small>
    <strong>{q.titulo}</strong>
    {q.detalle && <p>{q.detalle}</p>}
    {q.emitido && <small>Emitido el {fechaCorta(q.emitido)}</small>}
    {q.pagado !== null && <p>Pagado en dinero · {pesos(q.pagado)}</p>}
    {q.total !== null && <p>Total de la venta · {pesos(q.total)}</p>}
    <div className="tc-preview"><span>{q.sellos ? precioEnSellos(q.sellos) : 'Crédito'}</span><strong>{pesos(q.importe)}</strong></div>
    {q.total !== null && <p>Resta pagar {pesos(q.total - q.importe)}</p>}
    {q.estado === 'pendiente' && <small>Vence el {fechaCorta(q.vence)} (hora argentina)</small>}
  </div>;
}

function Enlace({ token }: { token: string }) {
  const enlace = new URL('#/qr/' + token, servidorPiloto()).href;
  const campo = useRef<HTMLInputElement>(null);
  const [copiado, setCopiado] = useState('');
  async function copiar() {
    try {
      await navigator.clipboard.writeText(enlace);
      setCopiado('Enlace copiado.');
    } catch {
      campo.current?.select();
      setCopiado('Copiá el enlace seleccionado.');
    }
  }
  return <div className="tc-qr-enlace">
    <QRCodeSVG title="Código de un solo uso para escanear desde la billetera" value={enlace} size={232} level="M" marginSize={4}/>
    {['localhost', '127.0.0.1', '[::1]'].includes(new URL(enlace).hostname) &&
      <small className="tc-qr-local">Para escanear desde otro dispositivo, abrí la caja desde la dirección de red de la computadora.</small>}
    <div className="tc-search">
      <input ref={campo} aria-label="Enlace del QR" value={enlace} readOnly onFocus={e => e.currentTarget.select()}/>
      <button className="tc-secondary" onClick={copiar}>Copiar enlace</button>
    </div>
    {copiado && <small role="status">{copiado}</small>}
  </div>;
}

function Formulario({ abrir }: { abrir: (q: CodigoCaja) => void }) {
  const [modo, setModo] = useState<Operacion>('compra');
  const [tipo, setTipo] = useState('Ticket');
  const [numero, setNumero] = useState('');
  const [importe, setImporte] = useState('');
  const [emision, setEmision] = useState(horaCaja);
  const [cantidad, setCantidad] = useState('1');
  const [promo, setPromo] = useState('');
  const [ofertas, setOfertas] = useState<Promocion[]>([]);
  const [error, setError] = useState('');
  const [ocupado, setOcupado] = useState(false);
  const [token] = useState(nuevoToken);
  const compra = modo === 'compra';
  const oferta = ofertas.find(p => p.id === promo);
  const sellos = oferta?.sellos ?? Number(cantidad);
  const dinero = leerPesos(importe);
  const valor = compra ? (dinero ? calcularCredito(dinero).credito : 0) : sellos * SELLO_CENTAVOS;

  useEffect(() => {
    if (compra) return;
    let activa = true;
    pedir<{ promociones: Promocion[] }>('canjes/caja')
      .then(d => { if (activa) setOfertas(d.promociones); })
      .catch(e => { if (activa) setError(mensaje(e)); });
    return () => { activa = false; };
  }, [compra]);

  function cambiar(siguiente: Operacion) {
    if (modo === siguiente) return;
    setModo(siguiente);
    setError('');
    setImporte('');
    setPromo('');
    setEmision(horaCaja());
  }

  async function generar(e: FormEvent) {
    e.preventDefault();
    if (ocupado) return;
    setOcupado(true);
    setError('');
    try {
      const detalle = compra ? { pagado: dinero, emitido: new Date(emision + '-03:00').toISOString() }
        : { sellos, total: oferta ? null : dinero, promoId: oferta?.id, revision: oferta?.revision };
      abrir(await pedir<CodigoCaja>('qr/emitir', { token, operacion: modo, tipo, numero: Number(numero), ...detalle }));
    } catch (e) { setError(mensaje(e)); }
    finally { setOcupado(false); }
  }

  return <section className="tc-card">
    <h2>Generar un QR</h2>
    <div className="tc-actions">
      <button className={compra ? 'tc-primary' : 'tc-secondary'} aria-pressed={compra} disabled={ocupado} onClick={() => cambiar('compra')}>Sumar crédito</button>
      <button className={compra ? 'tc-secondary' : 'tc-primary'} aria-pressed={!compra} disabled={ocupado} onClick={() => cambiar('canje')}>Canjear sellos</button>
    </div>
    <form onSubmit={generar}>
      <fieldset disabled={ocupado}>
        <div className="tc-pair">
          <label>Comprobante<select value={tipo} onChange={e => setTipo(e.target.value)}>
            {['Ticket','Factura A','Factura B','Factura C'].map(t => <option key={t}>{t}</option>)}
          </select></label>
          <label>Número del ticket<input required inputMode="numeric" pattern="[0-9]{1,8}" maxLength={8} placeholder="00000001" value={numero} onChange={e => setNumero(e.target.value)}/></label>
        </div>
        {compra ? <label>Emisión del ticket (hora argentina)
          <input type="datetime-local" step="1" required value={emision} onChange={e => setEmision(e.target.value)}/>
          <small>El cliente tiene 24 horas desde la emisión para reclamar el crédito.</small>
        </label> : <>
          <label>Beneficio<select value={promo} onChange={e => setPromo(e.target.value)}>
            <option value="">Descuento en la compra</option>
            {ofertas.map(p => <option key={p.id} value={p.id}>{p.titulo} · {precioEnSellos(p.sellos)}</option>)}
          </select></label>
          {oferta ? <p>{oferta.detalle}</p> :
            <label>Sellos a cobrar<input type="number" min="1" max="2147483647" step="1" required value={cantidad} onChange={e => setCantidad(e.target.value)}/></label>}
        </>}
        {(compra || !oferta) && <label>{compra ? 'Importe pagado en dinero' : 'Total antes del descuento'}
          <input required autoComplete="off" inputMode="decimal" placeholder="Ej. 6.000,00" value={importe} onChange={e => setImporte(e.target.value)}/>
          {importe && !dinero && <small>Ingresá el importe en pesos y usá coma para los centavos.</small>}
        </label>}
        <div className="tc-preview"><span>{compra ? 'Crédito a sumar' : precioEnSellos(sellos)}</span><strong>{pesos(valor)}</strong></div>
        {!compra && <small>El cliente tiene cinco minutos para aprobar el canje.</small>}
        {error && <p className="tc-error" role="alert">{error}</p>}
        <button className="tc-primary" disabled={!valor || !Number(numero) || (!oferta && !dinero)}>{ocupado ? 'Generando…' : 'Generar QR'}</button>
      </fieldset>
    </form>
  </section>;
}

function MostrarCaja({ codigo: q, cambiar, volver }: {
  codigo: CodigoCaja; cambiar: (q: CodigoCaja) => void; volver: () => void;
}) {
  const [error, setError] = useState('');
  const [ocupado, setOcupado] = useState(false);
  const pendiente = q.estado === 'pendiente';

  useEffect(() => {
    if (!pendiente || ocupado) return;
    let activa = true, enCurso = false;
    async function actualizar() {
      if (enCurso || document.hidden) return;
      enCurso = true;
      try {
        const actual = await pedir<CodigoCaja>('qr/ver', { token: q.token });
        if (activa) { cambiar(actual); setError(''); }
      } catch (e) { if (activa) setError(mensaje(e)); }
      finally { enCurso = false; }
    }
    void actualizar();
    const timer = window.setInterval(actualizar, 2500);
    document.addEventListener('visibilitychange', actualizar);
    return () => { activa = false; window.clearInterval(timer); document.removeEventListener('visibilitychange', actualizar); };
  }, [q.token, pendiente, ocupado, cambiar]);

  async function cancelar() {
    setOcupado(true);
    try { cambiar(await pedir<CodigoCaja>('qr/cancelar', { token: q.token })); setError(''); }
    catch (e) { setError(mensaje(e)); }
    finally { setOcupado(false); }
  }

  return <section className="tc-card tc-qr-detalle">
    <h2 role="status">{pendiente ? 'Esperando al cliente' : estado(q)}</h2>
    {q.estado === 'confirmado' && <div className="tc-success"><Icon name="check"/>{q.cliente} · {pesos(q.importe)}</div>}
    {pendiente && <Enlace token={q.token}/>}
    <Resumen codigo={q}/>
    {error && <p role="alert" className="tc-error">{error}</p>}
    <div className="tc-actions">
      <button disabled={ocupado} className="tc-secondary" onClick={volver}>Nuevo QR</button>
      {pendiente && <button disabled={ocupado} className="tc-link" onClick={cancelar}>Cancelar QR</button>}
    </div>
  </section>;
}

export function QrCaja({ cuenta }: { cuenta: Cuenta }) {
  const [seleccion, setSeleccion] = useState<CodigoCaja | null>(null);
  const [lista, setLista] = useState<CodigoCaja[]>([]);
  const [error, setError] = useState('');
  const [recarga, setRecarga] = useState(0);

  useEffect(() => {
    let activa = true;
    pedir<CodigoCaja[]>('qr').then(q => { if (activa) { setLista(q); setError(''); } })
      .catch(e => { if (activa) setError(mensaje(e)); });
    return () => { activa = false; };
  }, [seleccion?.id, seleccion?.estado, recarga]);

  return <main className="tc-main">
    <p className="tc-label">{cuenta.local} · Punto de venta {cuenta.punto}</p>
    <h1>Código QR</h1>
    <p className="tc-intro">El cliente escanea el código con la cámara del celular y confirma en su billetera.</p>
    <div className="tc-layout">
      {seleccion ? <MostrarCaja key={seleccion.id} codigo={seleccion} cambiar={setSeleccion} volver={() => setSeleccion(null)}/> : <Formulario abrir={setSeleccion}/>}
      <aside className="tc-card tc-qr-lista">
        <div><h2>QR de esta caja</h2><button className="tc-link" onClick={() => setRecarga(n => n + 1)}>Actualizar</button></div>
        {error && <p role="alert" className="tc-error">{error}</p>}
        {!error && !lista.length && <p>Acá podés volver a mostrar los códigos que generes y consultar su estado.</p>}
        {lista.map(q => <button key={q.id} className="tc-qr-fila" aria-pressed={seleccion?.id === q.id} onClick={() => setSeleccion(q)}>
          <span>{q.operacion === 'compra' ? 'Sumar' : 'Canjear'} · {pesos(q.importe)}<small>{q.ticket}</small></span>
          <small>{estado(q)}</small>
        </button>)}
      </aside>
    </div>
  </main>;
}

export function QrCliente({ token, volver }: { token: string; volver: () => void }) {
  return <AprobarQr key={token} token={token} volver={volver}/>;
}

function AprobarQr({ token, volver }: { token: string; volver: () => void }) {
  const [codigo, setCodigo] = useState<Codigo | null>(null);
  const [error, setError] = useState('');
  const [ocupado, setOcupado] = useState(false);
  const [recarga, setRecarga] = useState(0);

  useEffect(() => {
    let activa = true;
    setCodigo(null);
    setError('');
    pedir<Codigo>('qr/ver', { token }).then(q => { if (activa) setCodigo(q); })
      .catch(e => { if (activa) setError(mensaje(e)); });
    return () => { activa = false; };
  }, [token, recarga]);

  async function responder(accion: 'confirmar' | 'rechazar') {
    setOcupado(true);
    setError('');
    try { setCodigo(await pedir<Codigo>('qr/' + accion, { token })); }
    catch (e) { setError(mensaje(e)); }
    finally { setOcupado(false); }
  }

  const canje = codigo?.operacion === 'canje';
  return <main className="tc-main tc-wallet">
    <p className="tc-label">{codigo?.local ?? 'Mi billetera'}</p>
    <h1>{codigo ? (canje ? 'Canjear sellos' : 'Sumar crédito') : 'Código QR'}</h1>
    <section className="tc-card tc-qr-detalle">
      {!codigo && !error && <p role="status">Consultando el código…</p>}
      {codigo && <>
        <Resumen codigo={codigo}/>
        {codigo.estado === 'pendiente' ? <>
          <button className="tc-primary" disabled={ocupado} onClick={() => responder('confirmar')}>
            {ocupado ? 'Procesando…' : canje ? 'Aprobar el uso de ' + precioEnSellos(codigo.sellos!) : 'Sumar ' + pesos(codigo.importe)}
          </button>
          {canje && <button className="tc-secondary" disabled={ocupado} onClick={() => responder('rechazar')}>Rechazar canje</button>}
        </> : <p role="status" className={codigo.estado === 'confirmado' ? 'tc-success' : 'tc-member'}>{estado(codigo)}</p>}
      </>}
      {error && <div className="tc-error" role="alert">{error} <button className="tc-link" onClick={() => setRecarga(n => n + 1)}>Consultar estado</button></div>}
      <button className="tc-link" disabled={ocupado} onClick={volver}>Ir a mi billetera</button>
    </section>
  </main>;
}
