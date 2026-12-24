import { lazy, Suspense, useEffect, useState, type FormEvent } from 'react';
import { Icon, Seal } from '../components/Icon';
import { Billetera } from './Billetera';
import { Caja } from './Caja';
import { CanjesCaja } from './CanjesCaja';
import { Promociones } from './Promociones';
import { Administracion } from './Administracion';
import { Metricas } from './Metricas';
import { Liquidaciones, Devoluciones } from './Liquidaciones';
import { QrCaja, QrCliente } from './Qr';
import { Reclamos } from './Reclamos';
import { mensaje, pedir, type Cuenta } from './api';
import { esMovil, servidorPiloto } from './movil';
import { ServidorMovil } from './ServidorMovil';
import './piloto.css';
import './portal.css';

const Mapa = lazy(() => import('./Mapa'));
const menu = {
  caja: ['Caja','receipt'], canjes: ['Canjes','ticket'], qr: ['Código QR','qr'], reclamos: ['Reclamos','chat'],
  devoluciones: ['Devoluciones','undo'], promociones: ['Promociones','gift'], metricas: ['Métricas','trend'],
  liquidacion: ['Liquidación','wallet'], comercios: ['Comercios','store'], cierres: ['Cierres','wallet'],
  actividad: ['Actividad','clock'], billetera: ['Billetera','wallet'], sumar: ['Sumar con QR','qr'], mapa: ['Mapa','place'],
};
type Opcion = keyof typeof menu;

function secciones(cuenta: Cuenta): Opcion[] {
  if (cuenta.rol === 'cliente') return ['billetera','sumar','mapa'];
  if (cuenta.rol === 'admin') return ['metricas','comercios','reclamos','cierres','actividad'];
  const caja: Opcion[] = ['caja','canjes','qr','reclamos','devoluciones'];
  if (cuenta.gestionaPromociones) caja.push('promociones','metricas','liquidacion');
  return caja;
}

function Portal({ cuenta, hash }: { cuenta: Cuenta; hash: string }) {
  const [expandido, setExpandido] = useState(false);
  const opciones = secciones(cuenta);
  const cliente = cuenta.rol === 'cliente';
  const admin = cuenta.rol === 'admin';
  const panel = opciones.find(opcion => hash === '#/' + opcion) ?? opciones[0];
  const token = hash.match(/^#\/qr\/([A-Za-z0-9_-]{32})$/)?.[1];
  function ir(opcion: Opcion) {
    window.location.hash = '/' + opcion;
    setExpandido(false);
    window.scrollTo(0,0);
  }
  if (token && cliente) return <QrCliente token={token} volver={() => ir('billetera')}/>;
  return <div className={cliente ? 'tp-cliente' : 'tp-portal'}>
    <nav className="tp-navegacion" aria-label={admin ? 'Administración' : cliente ? 'Mi cuenta' : 'Portal del local'}>
      {!cliente && <>
        <div className="tp-identidad">
          <small>{admin ? 'Administración' : cuenta.gestionaPromociones ? 'Responsable' : 'Caja'}</small>
          <strong>{cuenta.local || cuenta.nombre}</strong>
        </div>
        <button className="tp-menu" aria-expanded={expandido} onClick={() => setExpandido(!expandido)}>
          <Icon name={expandido ? 'x' : 'menu'}/>{expandido ? 'Cerrar menú' : menu[panel][0]}
        </button>
      </>}
      <div className={'tp-opciones' + (expandido ? ' tp-expandido' : '')}>
        {opciones.map(opcion => <button key={opcion} aria-pressed={panel === opcion} onClick={() => ir(opcion)}>
          <Icon name={menu[opcion][1]} size={20}/>{menu[opcion][0]}
        </button>)}
      </div>
    </nav>
    <div className="tp-contenido">
      {token && <p role="alert" className="tc-error">Abrí este código desde la billetera del cliente. <button className="tc-link" onClick={() => ir(panel)}>Volver</button></p>}
      {cuenta.rol === 'caja' && <div hidden={panel !== 'caja'}><Caja cuenta={cuenta} visible={panel === 'caja'}/></div>}
      {panel === 'canjes' && <CanjesCaja cuenta={cuenta}/>}
      {panel === 'qr' && <QrCaja cuenta={cuenta}/>}
      {(panel === 'reclamos' || panel === 'sumar') && <Reclamos rol={cuenta.rol}/>}
      {panel === 'devoluciones' && <Devoluciones/>}
      {panel === 'promociones' && <Promociones local={cuenta.local || ''}/>}
      {panel === 'metricas' && <Metricas admin={admin}/>}
      {(panel === 'liquidacion' || panel === 'cierres') && <Liquidaciones admin={admin}/>}
      {panel === 'comercios' && <Administracion/>}
      {panel === 'actividad' && <Administracion historial/>}
      {panel === 'billetera' && <Billetera cuenta={cuenta}/>}
      {panel === 'mapa' && <Suspense fallback={<p role="status">Abriendo mapa…</p>}><Mapa/></Suspense>}
    </div>
  </div>;
}

export default function Piloto() {
  const [cuenta, setCuenta] = useState<Cuenta | null>(null), [cargando, setCargando] = useState(true);
  const [clave, setClave] = useState(''), [error, setError] = useState(''), [ocupada, setOcupada] = useState(false);
  const [hash,setHash] = useState(window.location.hash);
  const configurado = !esMovil || !!servidorPiloto();
  useEffect(() => {
    let activa = true;
    const salir = () => { setCuenta(null); setClave(''); };
    const navegar = () => setHash(window.location.hash);
    window.addEventListener('hashchange',navegar);
    window.addEventListener('piloto:salir', salir);
    if (!configurado) setCargando(false);
    else pedir<Cuenta>('sesion').then(c => { if (activa) setCuenta(c); }).catch(e => {
      if (activa && e.status !== 401) setError(mensaje(e));
    }).finally(() => { if (activa) setCargando(false); });
    return () => {
      activa = false;
      window.removeEventListener('piloto:salir', salir);
      window.removeEventListener('hashchange', navegar);
    };
  }, [configurado]);
  async function ingresar(e: FormEvent) {
    e.preventDefault(); setOcupada(true); setError('');
    try { setCuenta(await pedir<Cuenta>('ingresar', { clave: clave.trim() })); setClave(''); }
    catch (e) { setError(mensaje(e)); }
    finally { setOcupada(false); }
  }
  async function salir() {
    setOcupada(true); setError('');
    try {
      await pedir('salir', {});
      setCuenta(null);
      if (!hash.startsWith('#/qr/')) window.location.hash = '';
    } catch (e) { setError(mensaje(e)); }
    finally { setOcupada(false); }
  }
  return <div className={'tc-shell' + (!cuenta ? ' tp-ingreso' : '')}>
    <header className="tc-top"><div className="tc-bar">
      <span className="tc-logo"><Seal size={37}/>tuCliente</span>
      {cuenta && <button className="tp-salir" disabled={ocupada} onClick={salir}><Icon name="exit"/>Cerrar sesión</button>}
    </div></header>
    {error && <p role="alert" className="tc-error tc-global">{error}</p>}
    {cargando ? <main className="tc-main" role="status">Abriendo tu cuenta…</main> :
      cuenta ? <Portal cuenta={cuenta} hash={hash}/> : <main className="tc-login tc-card">
        <div className="tp-tarjeta" aria-hidden="true"><Seal size={82} rotate={-15}/><Seal size={82} rotate={7}/><Seal size={82} rotate={-5}/></div>
        <h1>Ingresá a tuCliente</h1>
        {hash.startsWith('#/qr/') ? <p>Ingresá con tu billetera para revisar el código de caja.</p> :
          <p>Usá la clave privada de tu billetera, tu comercio o tu cuenta de administración.</p>}
        {esMovil && <ServidorMovil/>}
        {configurado && <form onSubmit={ingresar}><label>Clave de acceso<input type="password" autoComplete="current-password" required value={clave} onChange={e => setClave(e.target.value)}/></label>
          <button className="tc-primary" disabled={ocupada}>{ocupada ? 'Ingresando…' : 'Ingresar'}<Icon name="arrowRight"/></button></form>}
      </main>}
  </div>;
}
