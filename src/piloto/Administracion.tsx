import { useEffect, useState, type FormEvent } from 'react';
import { Icon } from '../components/Icon';
import { fechaCorta, mensaje, nuevoToken, pedir, type Local } from './api';
import { Promociones } from './Promociones';

type Ficha = Local & { punto: number; cuit: string | null; activo: boolean; revision: number };
type Acceso = { id: string; nombre: string; localId: string; responsable: boolean; habilitada: boolean };
type Cambio = { id: string; autor: string; accion: string; local: string; fecha: string };
type Red = { locales: Ficha[]; cajas: Acceso[]; actividad: Cambio[] };

function Formulario({ local, volver, listo }: { local?: Ficha; volver: () => void; listo: (id: string) => void }) {
  const [id] = useState(() => local?.id ?? nuevoToken());
  const [error, setError] = useState(''), [ocupado, setOcupado] = useState(false);
  async function guardar(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const datos = new FormData(e.currentTarget);
    const coordenada = (clave: string) => {
      const valor = String(datos.get(clave)).trim().replace(',', '.');
      if (!valor) return null;
      if (!Number.isFinite(Number(valor))) throw new Error('Revisá las coordenadas del mapa.');
      return Number(valor);
    };
    setOcupado(true);
    setError('');
    try {
      await pedir('admin/local', { ...Object.fromEntries(datos), id, revision: local?.revision ?? 0,
        punto: Number(datos.get('punto')), latitud: coordenada('latitud'), longitud: coordenada('longitud') });
      listo(id);
    } catch (err) { setError(mensaje(err)); }
    finally { setOcupado(false); }
  }
  return <form className="tc-card" onSubmit={guardar}>
    <h2>{local ? 'Editar comercio' : 'Nuevo comercio'}</h2>
    <label>Nombre del comercio<input name="nombre" defaultValue={local?.nombre} required maxLength={100} autoFocus/></label>
    <div className="tc-pair">
      <label>Rubro<input name="rubro" defaultValue={local?.rubro} maxLength={60} placeholder="Ej. Cafetería"/></label>
      <label>Punto de venta<input type="number" name="punto" min="1" max="99999" required defaultValue={local?.punto ?? 1} readOnly={!!local}/></label>
    </div>
    <label>CUIT del emisor<input name="cuit" maxLength={15} inputMode="numeric" defaultValue={local?.cuit ?? ''}/>
      <small>Se usa junto con el punto de venta para reconocer las facturas con QR.</small>
    </label>
    <label>Dirección<input name="direccion" defaultValue={local?.direccion} maxLength={180}/></label>
    <label>Horarios<input name="horarios" defaultValue={local?.horarios} placeholder="Lun a vie de 9 a 18" maxLength={160}/></label>
    <div className="tc-pair">
      <label>Latitud<input name="latitud" defaultValue={local?.latitud ?? ''} placeholder="-34,59"/></label>
      <label>Longitud<input name="longitud" defaultValue={local?.longitud ?? ''} placeholder="-58,43"/></label>
    </div>
    <small>Completá ambas coordenadas para que aparezca un pin en el mapa.</small>
    {error && <p role="alert" className="tc-error">{error}</p>}
    <div className="tc-actions">
      <button className="tc-primary" disabled={ocupado}>{ocupado ? 'Guardando…' : 'Guardar comercio'}</button>
      <button type="button" className="tc-link" disabled={ocupado} onClick={volver}>Cancelar</button>
    </div>
  </form>;
}

function AltaCaja({ local, recargar, cerrar }: { local: Ficha; recargar: () => void; cerrar: () => void }) {
  const [clave] = useState(nuevoToken), [cajaId] = useState(nuevoToken);
  const [error, setError] = useState(''), [nombre, setNombre] = useState('');
  const [guardando, setGuardando] = useState(false);
  async function crear(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const datos = new FormData(e.currentTarget);
    const nombre = String(datos.get('nombre')).trim();
    setGuardando(true);
    setError('');
    try {
      await pedir('admin/caja', { id: local.id, cajaId, nombre, clave, responsable: datos.get('rol') === 'responsable' });
      setNombre(nombre);
      recargar();
    } catch (err) { setError(mensaje(err)); }
    finally { setGuardando(false); }
  }
  if (nombre) return <div className="ta-entrega">
    <p role="status">Acceso creado para <strong>{nombre}</strong> en {local.nombre}.</p>
    <label>Clave privada de caja<input readOnly autoFocus onFocus={e => e.target.select()} value={clave}/></label>
    <small>Guardala y entregásela al titular. Se muestra una sola vez.</small>
    <button className="tc-secondary" onClick={cerrar}>Ya guardé la clave</button>
  </div>;
  return <form className="ta-entrega" onSubmit={crear}>
    <label>Nombre del acceso<input name="nombre" maxLength={100} autoFocus required placeholder="Ej. Caja turno tarde"/></label>
    <label>Permisos<select name="rol"><option value="caja">Caja</option><option value="responsable">Responsable del local</option></select></label>
    <small>La caja opera compras, canjes, reclamos y devoluciones. El responsable también administra promociones y consulta métricas y liquidaciones.</small>
    {error && <p className="tc-error" role="alert">{error}</p>}
    <div className="tc-actions">
      <button className="tc-primary" disabled={guardando}>Crear acceso</button>
      <button type="button" className="tc-link" disabled={guardando} onClick={cerrar}>Cancelar</button>
    </div>
  </form>;
}

function GestionLocal({ local, cajas, editar, recargar, promociones }: {
  local: Ficha; cajas: Acceso[]; editar: () => void; recargar: () => void; promociones: () => void;
}) {
  const [alta, setAlta] = useState(false), [esperando, setEsperando] = useState(false);
  const [confirmar, setConfirmar] = useState<Acceso | 'local' | null>(null), [error, setError] = useState('');
  async function cambiarEstado() {
    if (!confirmar || esperando) return;
    setEsperando(true);
    setError('');
    try {
      if (confirmar === 'local') await pedir('admin/estado',{ id:local.id, activo:!local.activo, revision:local.revision });
      else await pedir('admin/acceso',{ id:local.id, cajaId:confirmar.id, habilitada:!confirmar.habilitada });
      setConfirmar(null);
      recargar();
    } catch (e) { setError(mensaje(e)); }
    finally { setEsperando(false); }
  }
  return <section className="tc-card ta-ficha">
    <div className="ta-head"><h2>{local.nombre}</h2><button className="tc-secondary" onClick={editar}><Icon name="edit"/>Editar ficha</button></div>
    <p>{[local.rubro, 'Punto de venta ' + local.punto, local.cuit && 'CUIT ' + local.cuit].filter(Boolean).join(' · ')}</p>
    <div className="ta-info">
      <p><Icon name="place"/>{local.direccion || 'Sin dirección'}{local.latitud === null && ' · Sin pin en el mapa'}</p>
      <p><Icon name="clock"/>{local.horarios || 'Sin horarios'}</p>
    </div>
    <div className="tc-actions">
      <button className="tc-secondary" onClick={promociones}><Icon name="gift"/>Promociones</button>
      <button className="tc-link" onClick={() => setConfirmar('local')}>{local.activo ? 'Pausar comercio' : 'Reactivar comercio'}</button>
    </div>
    <div className="ta-head ta-separador"><h2>Cajas y responsables</h2>
      {!alta && <button className="tc-primary" onClick={() => setAlta(true)}><Icon name="plus"/>Nuevo acceso</button>}
    </div>
    {alta && <AltaCaja local={local} recargar={recargar} cerrar={() => setAlta(false)}/>}
    {!cajas.length && !alta && <p>Creá el primer acceso para que el local pueda operar.</p>}
    <ul className="ta-lista">{cajas.map(c => <li key={c.id}>
      <div><b>{c.nombre}</b><small>{c.responsable ? 'Responsable' : 'Caja'} · {c.habilitada ? 'Habilitado' : 'Deshabilitado'}</small></div>
      <button className="tc-link" onClick={() => setConfirmar(c)}>{c.habilitada ? 'Deshabilitar' : 'Habilitar'}</button>
    </li>)}</ul>
    {confirmar && <div className="ta-confirmar" role="group" aria-label="Confirmar cambio">
      <p>{confirmar === 'local' ? local.activo
        ? 'Al pausar este comercio se cierran sus sesiones, se cancelan los canjes pendientes y se ocultan sus ofertas y su ficha.'
        : 'El comercio volverá a aparecer en la red y sus cajas habilitadas podrán ingresar.'
        : (confirmar.habilitada ? 'Se cerrarán las sesiones de ' : 'Se habilitará el ingreso de ') + confirmar.nombre + '.'}</p>
      <div className="tc-actions"><button className="tc-primary" disabled={esperando} onClick={cambiarEstado}>Confirmar cambio</button>
        <button className="tc-link" disabled={esperando} onClick={() => setConfirmar(null)}>Cancelar</button></div>
    </div>}
    {error && <p role="alert" className="tc-error">{error}</p>}
  </section>;
}

export function Administracion({ historial = false }: { historial?: boolean }) {
  const [red,setRed] = useState<Red | null>(null), [recarga,setRecarga] = useState(0);
  const [vista,setVista] = useState<'detalle' | 'alta' | 'editar' | 'promos'>('detalle');
  const [error,setError] = useState(''), [busqueda,setBusqueda] = useState(''), [id,setId] = useState('');
  const [aviso,setAviso] = useState('');
  const actualizar = () => setRecarga(n => n + 1);
  useEffect(() => {
    let activo = true;
    pedir<Red>('admin').then(datos => { if (activo) { setRed(datos); setError(''); } })
      .catch(e => { if (activo) setError(mensaje(e)); });
    return () => { activo = false; };
  },[recarga]);
  const local = red?.locales.find(l => l.id === id) ?? red?.locales[0];
  const buscar = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
  const lista = red?.locales.filter(l => buscar(l.nombre + ' ' + l.rubro).includes(buscar(busqueda.trim())));
  if (vista === 'promos' && local) return <>
    <div className="tc-main ta-atras"><button className="tc-link" onClick={() => { setVista('detalle'); actualizar(); }}>Volver a comercios</button></div>
    <Promociones key={local.id} local={local.nombre} localId={local.id}/>
  </>;
  return <main className="tc-main">
    <div className="ta-head"><h1>{historial ? 'Actividad de la red' : 'Comercios'}</h1>
      {historial ? <button className="tc-secondary" onClick={actualizar}>Actualizar</button> :
        <button className="tc-primary" onClick={() => { setVista('alta'); setAviso(''); }}><Icon name="plus"/>Nuevo comercio</button>}</div>
    {error && <p role="alert" className="tc-error">{error} <button className="tc-link" onClick={actualizar}>Reintentar</button></p>}
    {!red && !error && <p role="status">Cargando comercios…</p>}
    {aviso && <p role="status" className="tc-success">{aviso}</p>}
    {red && (historial ? <section className="tc-card"><h2>Cambios en locales, accesos y promociones</h2>
      {!red.actividad.length && <p>Los cambios aparecerán acá con su fecha y responsable.</p>}
      <ul className="ta-lista">{red.actividad.map(c => <li key={c.id}><div><strong>{c.accion}</strong>
        <small>{c.local} · {c.autor}</small></div><small>{fechaCorta(c.fecha)}</small></li>)}</ul>
    </section> : <div className="ta-red">
      <section className="tc-card ta-locales">
        <label>Buscar comercio<input type="search" value={busqueda} onChange={e => setBusqueda(e.target.value)} placeholder="Nombre o rubro"/></label>
        {!lista?.length && <p>{busqueda ? 'Sin coincidencias.' : 'Todavía no hay comercios.'}</p>}
        {lista?.map(l => <button key={l.id} aria-pressed={vista !== 'alta' && local?.id === l.id}
          onClick={() => { setId(l.id); setVista('detalle'); setAviso(''); }}>
          <Icon name="store" size={21}/><span>{l.nombre}<small>{l.activo ? 'Activo' : 'Pausado'} · PV {l.punto}</small></span>
        </button>)}
      </section>
      {vista === 'alta' || vista === 'editar' ?
        <Formulario key={vista === 'alta' ? 'alta' : local?.id} local={vista === 'editar' ? local : undefined} volver={() => setVista('detalle')}
          listo={nuevo => { setId(nuevo); setBusqueda(''); setVista('detalle'); actualizar(); setAviso('Ficha guardada.'); }}/> :
        local && <GestionLocal key={local.id} local={local} cajas={red.cajas.filter(c => c.localId === local.id)}
          editar={() => { setAviso(''); setVista('editar'); }} recargar={actualizar} promociones={() => setVista('promos')}/>}
    </div>)}
  </main>;
}
