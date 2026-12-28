import { useEffect, useState } from 'react';
import { Icon } from '../components/Icon';
import { mensaje, pedir, pesos, precioEnSellos } from './api';
import './metricas.css';
import { DescargaCsv, montoCsv as moneda } from './DescargaCsv';

type Totales = {
  ventas: number; compras: number; aportes: number; comision: number; creditos: number;
  canjes: number; canjeado: number; sellos: number; devoluciones: number; devuelto: number;
};
type Periodo = Totales & {
  desde: string; hasta: string; clientes: number; recurrentes: number; primeras: number;
};
type Dia = Totales & { fecha: string };
type Comercio = { id: string; nombre: string };
type Informe = {
  actual: Periodo; anterior: Periodo; serie: Dia[]; locales: Comercio[];
  porLocal: (Comercio & Totales)[];
  qr: { caja: number; facturas: number; acreditadas: number; rechazadas: number; pendientes: number; segundos: number | null };
  beneficios: { local: string; titulo: string; promocion: boolean; cantidad: number; importe: number }[];
};

const fecha = new Intl.DateTimeFormat('es-AR', { day: 'numeric', month: 'short', timeZone: 'UTC' });
const fechaDia = (iso: string) => fecha.format(new Date(iso));
const rango = (p: Periodo) => fechaDia(p.desde) + ' – ' + fechaDia(p.hasta);
const porcentaje = new Intl.NumberFormat('es-AR', { style: 'percent', maximumFractionDigits: 1 });
const entero = (valor: number) => valor.toLocaleString('es-AR');
const promedio = (p: Periodo) => p.compras ? Math.round(p.ventas / p.compras) : 0;

function armarCsv(serie: Dia[]) {
  const lineas = serie.map(d => [
    d.fecha, moneda(d.ventas), d.compras, moneda(d.aportes), moneda(d.creditos), moneda(d.comision),
    d.canjes, d.sellos, moneda(d.canjeado), d.devoluciones, moneda(d.devuelto),
  ].join(';'));
  const cabecera = 'Fecha;Ventas participantes ARS;Compras;Aportes ARS;Crédito ARS;Comisión ARS;Canjes;Sellos;Canjeado ARS;Devoluciones;Devuelto ARS';
  return [cabecera, ...lineas].join('\r\n');
}

const cantidad = (n:number, singular:string) => entero(n) + ' ' + singular + (n === 1 ? '' : 's');

function Indicador({ titulo, valor, previo, formato = entero }: {
  titulo: string; valor: number; previo: number; formato?: (n: number) => string;
}) {
  return <div className="tm-indicador">
    <dt>{titulo}</dt>
    <dd>{formato(valor)}</dd>
    <dd className="tm-variacion">
      {previo > 0 && <b className={valor < previo ? 'tm-baja' : 'tm-sube'}>
        {valor > previo ? '+' : ''}{porcentaje.format((valor - previo) / previo)}
      </b>}
      Antes {formato(previo)}
    </dd>
  </div>;
}

const opciones = { ventas: 'Ventas', compras: 'Compras', canjes: 'Canjes' };
type Campo = keyof typeof opciones;

function Evolucion({ serie }: { serie: Dia[] }) {
  const [campo, setCampo] = useState<Campo>('ventas');
  const [seleccion, seleccionar] = useState<number | null>(null);
  const valores = serie.map(d => d[campo]);
  const maximo = Math.max(...valores);
  const formato = campo === 'ventas' ? pesos : entero;
  const indice = seleccion ?? valores.lastIndexOf(maximo);
  const lectura = fechaDia(serie[indice].fecha) + ' · ' + formato(valores[indice]);
  return <section className="tc-card tm-evolucion">
    <header className="tm-fila">
      <h2>Actividad diaria</h2>
      <select aria-label="Dato del gráfico" value={campo} onChange={e => {
        setCampo(e.target.value as Campo);
        seleccionar(null);
      }}>
        {Object.entries(opciones).map(([id, titulo]) => <option key={id} value={id}>{titulo}</option>)}
      </select>
    </header>
    {maximo === 0 ? <p className="tm-vacio">Todavía no hay {opciones[campo].toLowerCase()} en este período.</p> :
      <>
        <div className="tm-fila tm-lectura">
          <strong>{lectura}</strong>
          <small>Máximo {formato(maximo)}</small>
        </div>
        <div className="tm-grafico" onPointerMove={e => {
          if (e.pointerType !== 'mouse') return;
          const rect = e.currentTarget.getBoundingClientRect();
          const dia = Math.floor((e.clientX - rect.left) / rect.width * serie.length);
          seleccionar(Math.min(serie.length - 1, Math.max(0, dia)));
        }}>
          {valores.map((valor, i) => <span key={i} className={i === indice ? 'tm-elegido' : ''}>
            <i style={{ height: valor ? `max(3px, ${100 * valor / maximo}%)` : '0' }}/>
          </span>)}
          <input type="range" min="0" max={serie.length - 1} value={indice} aria-valuetext={lectura}
            aria-label={opciones[campo] + ' por día'} onChange={e => seleccionar(Number(e.target.value))}/>
        </div>
        <div className="tm-fila tm-eje" aria-hidden="true">
          {[0, Math.floor(serie.length / 2), serie.length - 1].map(i => <span key={i}>{fechaDia(serie[i].fecha)}</span>)}
        </div>
      </>}
  </section>;
}

function Publico({ periodo }: { periodo: Periodo }) {
  const { recurrentes, clientes, primeras } = periodo;
  const tasa = clientes ? recurrentes / clientes : 0;
  return <section className="tc-card tm-clientes">
    <h2>Clientes que volvieron</h2>
    <div className="tm-fila">
      <strong>{clientes ? porcentaje.format(tasa) : '—'}</strong>
      <span>{entero(recurrentes)} de {cantidad(clientes, 'cliente')}</span>
    </div>
    <div className="tm-medidor" aria-hidden="true"><span style={{ width: tasa * 100 + '%' }}/></div>
    <p>Compraron o canjearon en dos o más días del período.</p>
    <div className="tm-red">
      <Icon name="network" size={23}/>
      <div><b>Primeras visitas con canje · {entero(primeras)}</b>
        <small>Clientes que usaron sellos en su primera visita al local tras sumar en otro comercio.</small>
      </div>
    </div>
  </section>;
}

function Balance({ actual }: { actual: Periodo }) {
  return <section className="tc-card">
    <h2>Aportes y canjes</h2>
    <dl className="tm-detalle">
      <div><dt>Aporte total</dt><dd>{pesos(actual.aportes)}</dd></div>
      <div><dt>Crédito para clientes</dt><dd>{pesos(actual.creditos)}</dd></div>
      <div><dt>Comisión de Seven Cats</dt><dd>{pesos(actual.comision)}</dd></div>
      <div><dt>Canjes · {precioEnSellos(actual.sellos)}</dt><dd>{pesos(actual.canjeado)}</dd></div>
      <div><dt>Devoluciones · {entero(actual.devoluciones)}</dt><dd>{pesos(actual.devuelto)}</dd></div>
    </dl>
  </section>;
}

function Canales({ qr }: { qr: Informe['qr'] }) {
  const tiempo = qr.segundos;
  return <section className="tc-card tm-canales">
    <h2>Uso del QR</h2>
    <dl>
      <div><dt>Compras por QR de caja</dt><dd>{entero(qr.caja)}</dd></div>
      <div>
        <dt>Facturas recibidas</dt><dd>{entero(qr.facturas)}</dd>
        {qr.facturas > 0 && <dd><small>{cantidad(qr.acreditadas,'acreditada')} · {cantidad(qr.pendientes,'pendiente')} · {cantidad(qr.rechazadas,'rechazada')}</small></dd>}
      </div>
      <div><dt>Revisión promedio de facturas</dt>
        <dd>{tiempo === null ? '—' : tiempo < 60 ? tiempo + ' s' : entero(Math.round(tiempo / 60)) + ' min'}</dd>
      </div>
    </dl>
  </section>;
}

function Resultados({ informe, elegir }: { informe: Informe; elegir: (id: string) => void }) {
  const { actual, anterior, serie, beneficios, porLocal } = informe;
  return <>
    <div className="tm-fila tm-fechas">
      <p>{rango(actual)} <span>· Comparado con {rango(anterior)}</span></p>
      <DescargaCsv nombre={'tuCliente-' + actual.desde + '-' + actual.hasta} contenido={() => armarCsv(serie)}>Descargar datos diarios (CSV)</DescargaCsv>
    </div>
    <dl className="tc-card tm-indicadores">
      <Indicador titulo="Ventas que sumaron" valor={actual.ventas} previo={anterior.ventas} formato={pesos}/>
      <Indicador titulo="Compras acreditadas" valor={actual.compras} previo={anterior.compras}/>
      <Indicador titulo="Ticket promedio" valor={promedio(actual)} previo={promedio(anterior)} formato={pesos}/>
      <Indicador titulo="Canjes confirmados" valor={actual.canjes} previo={anterior.canjes}/>
    </dl>
    <div className="tm-grid">
      <Evolucion serie={serie}/>
      <Publico periodo={actual}/>
    </div>
    <div className="tm-grid">
      <section className="tc-card">
        <h2>Beneficios canjeados</h2>
        {beneficios.length === 0 ? <p>Cuando se confirme un canje, vas a ver acá los descuentos y promociones más usados.</p> :
          <ul className="tm-lista">
            {beneficios.map((b, i) => <li key={i}>
              <div><b>{b.titulo}</b><small>{b.promocion ? 'Promoción' : 'Descuento'} · {b.local}</small></div>
              <div><b>{entero(b.cantidad)} {b.cantidad === 1 ? 'canje' : 'canjes'}</b><small>{pesos(b.importe)}</small></div>
            </li>)}
          </ul>}
      </section>
      <Balance actual={actual}/>
    </div>
    <Canales qr={informe.qr}/>
    {porLocal.length > 0 && <section className="tc-card">
      <h2>Actividad por comercio</h2>
      <ul className="tm-lista">
        {porLocal.map(l => <li key={l.id}>
          <button className="tc-link" onClick={() => elegir(l.id)}>{l.nombre}</button>
          <div><b>{pesos(l.ventas)}</b><small>{cantidad(l.compras,'compra')} · {cantidad(l.canjes,'canje')}</small></div>
        </li>)}
      </ul>
    </section>}
    <small>Ventas y ticket promedio toman el dinero pagado en compras acreditadas. Los canjes se cuentan al confirmarse y las devoluciones en la fecha de reintegro. Horario de Argentina.</small>
  </>;
}

export function Metricas({ admin }: { admin: boolean }) {
  const [dias, setDias] = useState('30');
  const [local, setLocal] = useState('');
  const [informe, setInforme] = useState<Informe | null>(null);
  const [error, setError] = useState('');
  const [recarga, setRecarga] = useState(0);
  const [cargando, setCargando] = useState(true);
  useEffect(() => {
    let vigente = true;
    setCargando(true);
    setError('');
    const parametros = new URLSearchParams({ dias, local });
    pedir<Informe>('metricas?' + parametros).then(datos => {
      if (vigente) setInforme(datos);
    }).catch(e => {
      if (vigente) setError(mensaje(e));
    }).finally(() => { if (vigente) setCargando(false); });
    return () => { vigente = false; };
  }, [dias, local, recarga]);

  return <main className="tc-main tm-panel">
    <div className="tm-fila tm-titulo">
      <div>
        <p className="tc-label">{admin ? 'Seven Cats' : informe?.locales[0]?.nombre}</p>
        <h1>{admin ? 'Métricas de la red' : 'Métricas del local'}</h1>
      </div>
      <div className="tm-filtros">
        {admin && <label>Comercio
          <select value={local} onChange={e => setLocal(e.target.value)}>
            <option value="">Toda la red</option>
            {informe?.locales.map(l => <option key={l.id} value={l.id}>{l.nombre}</option>)}
          </select>
        </label>}
        <label>Período
          <select value={dias} onChange={e => setDias(e.target.value)}>
            {['7','30','90'].map(d => <option key={d} value={d}>Últimos {d} días</option>)}
          </select>
        </label>
        <button className="tc-secondary" aria-label="Actualizar métricas" title="Actualizar métricas"
          disabled={cargando} onClick={() => setRecarga(n => n + 1)}><Icon name="refresh"/></button>
      </div>
    </div>
    {cargando ? <p role="status">Consultando movimientos…</p> :
      error ? <p role="alert" className="tc-error">{error} <button className="tc-link" onClick={() => setRecarga(n => n + 1)}>Reintentar</button></p> :
        informe && <Resultados key={dias + ':' + local} informe={informe} elegir={id => {
          setLocal(id);
          window.scrollTo(0, 0);
        }}/>}
  </main>;
}
