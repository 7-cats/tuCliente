import { useEffect, useState, type FormEvent } from 'react';
import { Icon } from '../components/Icon';
import { fechaCorta, mensaje, pedir, pesos, precioEnSellos } from './api';
import './liquidaciones.css';
import { DescargaCsv, montoCsv as decimal } from './DescargaCsv';

type Linea = {
  concepto: 'Aporte' | 'Canje' | 'Devolución';
  id: string; fecha: string; ticket: string; importe: number; comision: number; pagado: number;
};
type Extracto = {
  id: string; nombre: string; neto: number; aportes: number; canjes: number; devoluciones: number;
  referencia?: string | null; registrado?: string | null; movimientos: Linea[];
};
type Cobertura = { billeteras: number; fondos: number; pagos: number; cobros: number };
type Mes = {
  actual: string; periodo: string; emitido: string | null; locales: Extracto[];
  cobertura?: Cobertura;
  totales: {
    aportes: number; canjes: number; devoluciones: number; comision: number; aCobrar: number; aPagar: number;
    cobrados: number; pagados: number; fondosTerceros: number; comisionConciliada: number; movimientoBilleteras: number;
  };
};
type Reintegro = {
  id: string; ticket: string; titulo: string; cliente: string; fecha: string; sellos: number; importe: number; devuelto: string | null;
};
const nombreMes = new Intl.DateTimeFormat('es-AR', { month: 'long', year: 'numeric', timeZone: 'UTC' });
const mesLargo = (periodo: string) => nombreMes.format(new Date(periodo + '-01T00:00:00Z'));
function moverMes(periodo: string, pasos: number) {
  const fecha = new Date(periodo + '-01T00:00:00Z');
  fecha.setUTCMonth(fecha.getUTCMonth() + pasos);
  return fecha.toISOString().slice(0, 7);
}

function armarExtracto(local: Extracto) {
  const lineas = local.movimientos.map(m => [fechaCorta(m.fecha), m.concepto, m.ticket, decimal(m.pagado),
    decimal(m.comision), decimal(m.concepto === 'Canje' ? -m.importe : m.importe)].join(';'));
  const contenido = ['Fecha Argentina;Concepto;Comprobante;Pagado en dinero;Comisión incluida;Saldo del local (+ paga / - cobra)',
    ...lineas, 'Total;;;;;' + decimal(local.neto)].join('\r\n');
  return contenido;
}

function Detalle({ local, periodo }: { local: Extracto; periodo: string }) {
  const [cantidad, setCantidad] = useState(10);
  if (!local.movimientos.length) return <p>Sin operaciones durante este mes.</p>;
  return <>
    <dl className="tc-liq-sumas">
      <div><dt>Aportes</dt><dd>{pesos(local.aportes)}</dd></div>
      <div><dt>Canjes a favor</dt><dd>− {pesos(local.canjes)}</dd></div>
      <div><dt>Devoluciones</dt><dd>+ {pesos(local.devoluciones)}</dd></div>
    </dl>
    <div className="tc-liq-linea">
      <h3>Movimientos del mes</h3>
      <DescargaCsv nombre={'Extracto ' + local.nombre + ' ' + periodo} contenido={() => armarExtracto(local)}>Descargar CSV</DescargaCsv>
    </div>
    <ul className="tc-liq-lista">{local.movimientos.slice(0, cantidad).map(m =>
      <li key={m.concepto + m.id}>
        <div><strong>{m.concepto}</strong> · {m.ticket}
          <small>{fechaCorta(m.fecha)}{m.pagado > 0 && ' · Compra de ' + pesos(m.pagado)}</small>
        </div>
        <strong>{m.concepto === 'Canje' ? '− ' : '+ '}{pesos(m.importe)}</strong>
      </li>)}</ul>
    {local.movimientos.length > cantidad &&
      <button className="tc-link" onClick={() => setCantidad(cantidad + 20)}>Ver más movimientos</button>}
  </>;
}

function EstadoLocal({ local, mes, admin, ocupado, conciliar }: {
  local: Extracto; mes: Mes; admin: boolean; ocupado: boolean;
  conciliar: (local: Extracto, referencia: string) => void;
}) {
  const [referencia, setReferencia] = useState('');
  const saldo = local.neto > 0 ? 'A pagar' : local.neto < 0 ? 'A cobrar' : 'Saldado';
  const accion = local.neto > 0 ? 'cobro' : 'pago';
  const absoluto = pesos(Math.abs(local.neto));
  const titulo = <div className="tc-liq-linea tc-liq-local">
    <div><h2>{local.nombre}</h2>
      <small>{local.movimientos.length === 1 ? '1 movimiento' : local.movimientos.length + ' movimientos'}</small>
    </div>
    <div><small>{local.referencia ? 'Conciliado' : admin && local.neto ? (local.neto > 0 ? 'El comercio paga' : 'El comercio cobra') : saldo}</small>
      <strong>{absoluto}</strong></div>
  </div>;
  const contenido = <>
    {local.referencia && local.registrado && <p className="tc-success">Transferencia simulada · {local.referencia} · {fechaCorta(local.registrado)}</p>}
    {mes.emitido && !local.referencia && local.neto !== 0 && (admin
      ? <form className="tc-liq-pago" onSubmit={e => { e.preventDefault(); conciliar(local, referencia.trim()); }}>
          <label>Referencia del {accion} simulado
            <input required maxLength={100} disabled={ocupado} placeholder="Ej. DEMO-102" value={referencia} onChange={e => setReferencia(e.target.value)}/>
          </label>
          <button className="tc-primary" disabled={ocupado || !referencia.trim()}>Registrar {accion} de {absoluto}</button>
        </form>
      : <p>Transferencia pendiente de conciliación.</p>)}
    <Detalle local={local} periodo={mes.periodo}/>
  </>;
  if (!admin) return <section className="tc-card">{titulo}{contenido}</section>;
  return <details className="tc-card tc-liq-detalle">
    <summary>{titulo}<Icon name="arrowRight" size={20}/></summary>
    {contenido}
  </details>;
}

function ResumenRed({ mes }: { mes: Mes }) {
  const t = mes.totales;
  return <section className="tc-card">
    <h2>Resumen de la red</h2>
    <dl className="tc-liq-indicadores">
      <div><dt>Cobros pendientes</dt><dd>{pesos(t.aCobrar)}</dd></div>
      <div><dt>Pagos pendientes</dt><dd>{pesos(t.aPagar)}</dd></div>
      <div><dt>Comisión con IVA</dt><dd>{pesos(t.comision)}</dd></div>
      <div><dt>Variación de billeteras</dt><dd>{pesos(t.movimientoBilleteras)}</dd></div>
    </dl>
    <p>El aporte de {pesos(t.aportes)} incluye la comisión. La red recibió canjes por {pesos(t.canjes)} y devolvió sellos por {pesos(t.devoluciones)}.</p>
    {mes.emitido && <div className="tc-liq-fondos">
      <h3>Conciliación simulada del período</h3>
      <dl className="tc-liq-indicadores">
        <div><dt>Cobrado a locales</dt><dd>{pesos(t.cobrados)}</dd></div>
        <div><dt>Pagado a locales</dt><dd>{pesos(t.pagados)}</dd></div>
        <div><dt>Comisión conciliada</dt><dd>{pesos(t.comisionConciliada)}</dd></div>
        <div><dt>Fondos de terceros · neto</dt><dd>{pesos(t.fondosTerceros)}</dd></div>
      </dl>
      <small>El neto de terceros surge de los cobros menos los pagos y la comisión de los comercios saldados en este mes.</small>
    </div>}
  </section>;
}

function CoberturaActual({ datos }: { datos: Cobertura }) {
  const diferencia = datos.fondos - datos.billeteras - datos.pagos;
  return <details className="tc-card tc-liq-detalle">
    <summary>
      <div className="tc-liq-linea tc-liq-local">
        <div><h2>Cobertura actual de la red</h2><small>Acumulado de todos los meses · Simulación</small></div>
        <div><small>{diferencia < 0 ? 'Por cubrir' : 'Diferencia'}</small><strong>{pesos(Math.abs(diferencia))}</strong></div>
      </div>
      <Icon name="arrowRight" size={20}/>
    </summary>
    <dl className="tc-liq-indicadores">
      <div><dt>Fondos de terceros</dt><dd>{pesos(datos.fondos)}</dd></div>
      <div><dt>Saldo en billeteras</dt><dd>{pesos(datos.billeteras)}</dd></div>
      <div><dt>Pagos pendientes</dt><dd>{pesos(datos.pagos)}</dd></div>
      <div><dt>Cobros pendientes</dt><dd>{pesos(datos.cobros)}</dd></div>
    </dl>
    <p>Comparamos los fondos conciliados de terceros con las billeteras actuales y los pagos pendientes de los cierres emitidos. Los cobros pendientes suman fondos al conciliarlos.</p>
  </details>;
}

export function Liquidaciones({ admin }: { admin: boolean }) {
  const [periodo, setPeriodo] = useState('');
  const [mes, setMes] = useState<Mes | null>(null);
  const [error, setError] = useState(''), [aviso, setAviso] = useState('');
  const [ocupado, setOcupado] = useState(true), [confirmar, setConfirmar] = useState(false);
  const [version, setVersion] = useState(0);
  useEffect(() => {
    let vigente = true;
    setOcupado(true); setError(''); setAviso(''); setConfirmar(false); setMes(null);
    pedir<Mes>('liquidaciones' + (periodo ? '?periodo=' + encodeURIComponent(periodo) : ''))
      .then(datos => { if (vigente) setMes(datos); })
      .catch(e => { if (vigente) setError(mensaje(e)); })
      .finally(() => { if (vigente) setOcupado(false); });
    return () => { vigente = false; };
  }, [periodo, version]);

  async function registrar(local?: Extracto, referencia?: string) {
    if (!mes || ocupado) return;
    setOcupado(true); setAviso(''); setError('');
    try {
      const datos = local
        ? { periodo: mes.periodo, localId: local.id, neto: local.neto, referencia }
        : { periodo: mes.periodo };
      const actualizado = await pedir<Mes>(local ? 'liquidaciones/conciliar' : 'liquidaciones/cerrar', datos);
      setMes(actualizado); setConfirmar(false);
      setAviso(local ? 'Transferencia simulada registrada para ' + local.nombre + '.' : 'Cierre emitido para ' + mesLargo(mes.periodo) + '.');
    } catch (e) { setError(mensaje(e)); }
    finally { setOcupado(false); }
  }
  const tieneActividad = mes?.locales.some(l => l.movimientos.length);
  return <main className="tc-main tc-liq">
    <div className="tc-liq-linea">
      <h1>{admin ? 'Cierres mensuales' : 'Mi liquidación'}</h1>
      <div className="tc-actions tc-liq-selector">
        <button className="tc-secondary" aria-label="Mes anterior" disabled={ocupado || !mes}
          onClick={() => mes && setPeriodo(moverMes(mes.periodo, -1))}><Icon name="arrowLeft"/></button>
        <label><span className="tc-reader">Mes de liquidación</span>
          <input type="month" max={mes?.actual} value={periodo || mes?.periodo || ''} disabled={ocupado}
            onChange={e => setPeriodo(e.target.value)}/>
        </label>
        <button className="tc-secondary" aria-label="Mes siguiente" disabled={ocupado || !mes || mes.periodo === mes.actual}
          onClick={() => mes && setPeriodo(moverMes(mes.periodo, 1))}><Icon name="arrowRight"/></button>
        <button className="tc-secondary" disabled={ocupado} aria-label="Actualizar liquidación" onClick={() => setVersion(v => v + 1)}><Icon name="refresh"/></button>
      </div>
    </div>
    {error && <p role="alert" className="tc-error">{error}</p>}
    {aviso && <p role="status" className="tc-success">{aviso}</p>}
    {!mes && ocupado && <p role="status">Consultando el mes…</p>}
    {mes && <>
      <div className="tc-liq-linea">
        <p className="tc-intro">{mes.emitido ? 'Cierre emitido el ' + fechaCorta(mes.emitido) :
          mes.periodo === mes.actual ? 'Mes en curso. Los importes pueden cambiar hasta el último día del mes en Argentina.' :
          'Vista previa del mes pendiente de cierre.'}</p>
        {admin && tieneActividad && !mes.emitido && mes.periodo < mes.actual && !confirmar &&
          <button className="tc-primary" onClick={() => setConfirmar(true)}>Emitir cierre</button>}
      </div>
      {confirmar && <section className="tc-card">
        <h2>Confirmar cierre de {mesLargo(mes.periodo)}</h2>
        <p>Los importes de cada comercio quedarán fijos. Las devoluciones posteriores se registrarán en el mes en que se hagan.</p>
        <div className="tc-actions">
          <button className="tc-primary" disabled={ocupado} onClick={() => void registrar()}>Confirmar cierre</button>
          <button className="tc-link" disabled={ocupado} onClick={() => setConfirmar(false)}>Cancelar</button>
        </div>
      </section>}
      {!tieneActividad ? <section className="tc-card"><h2>Sin movimientos en {mesLargo(mes.periodo)}</h2>
        <p>Elegí otro mes para consultar los aportes, canjes y devoluciones.</p></section> : <>
        {admin && <><ResumenRed mes={mes}/><h2>Saldo de cada comercio</h2></>}
        {mes.locales.filter(l => l.movimientos.length).map(l =>
          <EstadoLocal key={mes.periodo + l.id} local={l} mes={mes} admin={admin} ocupado={ocupado}
            conciliar={(local, referencia) => void registrar(local, referencia)}/>)}
      </>}
      {admin && mes.cobertura && <CoberturaActual datos={mes.cobertura}/>}
    </>}
  </main>;
}

export function Devoluciones() {
  const [tipo, setTipo] = useState('Ticket'), [numero, setNumero] = useState('');
  const [canjes, setCanjes] = useState<Reintegro[]>([]);
  const [elegido, setElegido] = useState('');
  const [error, setError] = useState(''), [ocupado, setOcupado] = useState(false);
  function limpiar() { setCanjes([]); setElegido(''); setError(''); }
  async function buscar(e: FormEvent) {
    e.preventDefault(); limpiar(); setOcupado(true);
    try {
      const query = new URLSearchParams({ tipo, numero });
      setCanjes(await pedir<Reintegro[]>('liquidaciones/devoluciones?' + query));
    } catch (e) { setError(mensaje(e)); }
    finally { setOcupado(false); }
  }
  async function devolver(id: string) {
    setOcupado(true); setError('');
    try {
      const canje = await pedir<Reintegro>('liquidaciones/devoluciones', { id });
      setCanjes(lista => lista.map(c => c.id === id ? canje : c));
      setElegido('');
    } catch (e) { setError(mensaje(e)); }
    finally { setOcupado(false); }
  }
  return <main className="tc-main"><h1>Devolver sellos</h1>
    <p className="tc-intro">Buscá el comprobante del canje en este punto de venta.</p>
    <div className="tc-layout"><section className="tc-card">
      <form onSubmit={buscar}>
        <div className="tc-pair">
          <label>Comprobante<select value={tipo} disabled={ocupado} onChange={e => { limpiar(); setTipo(e.target.value); }}>
            {['Ticket', 'Factura A', 'Factura B', 'Factura C'].map(t => <option key={t}>{t}</option>)}
          </select></label>
          <label>Número del ticket<input required inputMode="numeric" pattern="[0-9]{1,8}" maxLength={8}
            value={numero} disabled={ocupado} onChange={e => { limpiar(); setNumero(e.target.value); }}/></label>
        </div>
        <button className="tc-primary" disabled={ocupado}>Buscar canje</button>
      </form>
      {error && <p className="tc-error" role="alert">{error}</p>}
    </section>
    {canjes.length > 0 && <section className="tc-card"><h2>{canjes[0].ticket}</h2>
      <ul className="tc-offers">{canjes.map(c => <li key={c.id}>
        <strong>{c.cliente}</strong>
        <p>{c.titulo} · {precioEnSellos(c.sellos)} · {pesos(c.importe)}</p>
        <small>Canje del {fechaCorta(c.fecha)}</small>
        {c.devuelto ? <p className="tc-success" role="status">Sellos devueltos el {fechaCorta(c.devuelto)}</p> :
          elegido !== c.id ? <button className="tc-link" disabled={ocupado} onClick={() => setElegido(c.id)}>Devolver sellos</button> :
          <><p>Se devolverán {pesos(c.importe)} en sellos a la billetera de {c.cliente} y se ajustará la liquidación del local.</p>
            <div className="tc-actions">
              <button className="tc-primary" disabled={ocupado} onClick={() => void devolver(c.id)}>Confirmar devolución</button>
              <button className="tc-link" disabled={ocupado} onClick={() => setElegido('')}>Cancelar</button>
            </div></>}
      </li>)}</ul>
    </section>}
    </div>
  </main>;
}
