import { useEffect, useRef, useState } from 'react';
import { circleMarker, latLngBounds, map, tileLayer, type Map as MapaLeaflet } from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { Icon } from '../components/Icon';
import { mensaje, pedir, precioEnSellos, type Billetera, type Local } from './api';

function Plano({ locales, seleccionado, elegir }: { locales: Local[]; seleccionado: string; elegir: (id:string) => void }) {
  const contenedor = useRef<HTMLDivElement>(null);
  const plano = useRef<MapaLeaflet>();
  const [error, setError] = useState(false);
  useEffect(() => {
    const mapa = map(contenedor.current!, { scrollWheelZoom: false, attributionControl: true });
    plano.current = mapa;
    const limites = latLngBounds([]);
    const capa = tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
      maxZoom:19,
    });
    capa.on('tileerror',() => setError(true));
    capa.on('tileload',() => setError(false));
    capa.addTo(mapa);
    locales.forEach(l => {
      if (l.latitud == null || l.longitud == null) return;
      const punto: [number,number] = [l.latitud,l.longitud];
      limites.extend(punto);
      const etiqueta = document.createElement('strong');
      etiqueta.textContent = l.nombre;
      circleMarker(punto,{ radius:10, weight:3, color:'#fff', fillColor:'#b8344e', fillOpacity:1 })
        .bindTooltip(etiqueta,{permanent:true,direction:'top',offset:[0,-9]})
        .on('click',() => elegir(l.id)).addTo(mapa);
    });
    if (limites.isValid()) mapa.fitBounds(limites,{ padding: [54,52], maxZoom:16 });
    const tamano = new ResizeObserver(() => mapa.invalidateSize());
    tamano.observe(contenedor.current!);
    return () => { tamano.disconnect(); mapa.remove(); plano.current = undefined; };
  },[locales,elegir]);
  useEffect(() => {
    const elegido = locales.find(l => l.id === seleccionado);
    if (elegido?.latitud != null && elegido.longitud != null) plano.current?.setView([elegido.latitud,elegido.longitud],16);
  },[locales,seleccionado]);
  return <>
    <div className="ta-mapa" ref={contenedor} role="region" aria-label="Mapa de los comercios de la red"/>
    {error && <small>No se pudo cargar parte del mapa. Podés consultar las direcciones en el listado.</small>}
  </>;
}

export default function Mapa() {
  const [datos,setDatos] = useState<Billetera | null>(null);
  const [elegido,elegir] = useState(''), [busqueda,setBusqueda] = useState(''), [error,setError] = useState('');
  const [cambio,recargar] = useState(0);
  useEffect(() => {
    let activo = true;
    pedir<Billetera>('billetera').then(d => { if (activo) { setDatos(d); setError(''); } })
      .catch(e => { if (activo) setError(mensaje(e)); });
    return () => { activo = false; };
  },[cambio]);
  const buscar = (texto:string) => texto.toLowerCase().normalize('NFD').replace(/\p{M}/gu,'');
  const coinciden = datos?.locales.filter(l => buscar([l.nombre,l.direccion,l.rubro,
    ...datos.promociones.filter(p => p.localId === l.id).map(p => p.titulo)].join(' ')).includes(buscar(busqueda.trim())));
  const visibles = coinciden?.sort((a,b) => Number(b.id === elegido) - Number(a.id === elegido));
  return <main className="tc-main tc-wallet">
    <h1>Comercios de la red</h1>
    <p className="tc-intro">En cada local sumás el 4,5% de lo que pagás en dinero. Cada sello vale $500.</p>
    {error && <p role="alert" className="tc-error">{error} <button className="tc-link" onClick={() => recargar(n => n+1)}>Reintentar</button></p>}
    {datos ? <>
      <section className="tc-card ta-directorio">
        <label>Buscar un local o promoción<input type="search" placeholder="Nombre, rubro, dirección o beneficio" value={busqueda}
          onChange={e => { setBusqueda(e.target.value); elegir(''); }}/></label>
        {datos.locales.some(l => l.latitud !== null) &&
          <Plano locales={datos.locales} seleccionado={elegido} elegir={elegir}/>}
        {!!busqueda && elegido && !visibles?.find(l => l.id === elegido) && <button className="tc-link" onClick={() => setBusqueda('')}>Ver el comercio seleccionado</button>}
      </section>
      {visibles?.map(l => <section className={'tc-card ta-lugar' + (l.id === elegido ? ' ta-elegido' : '')} key={l.id}>
        <small>{l.rubro}</small><h2>{l.nombre}</h2>
        {l.direccion && <p>{l.direccion}</p>}
        {l.horarios && <p>{l.horarios}</p>}
        {datos.promociones.filter(p => p.localId === l.id).map(p => <div className="ta-promo" key={p.id}>
          <b>{p.titulo} · {precioEnSellos(p.sellos)}</b>
          {p.detalle && <small>{p.detalle}</small>}
        </div>)}
        <div className="tc-actions">
          {l.latitud !== null && <button className="tc-link" onClick={() => { elegir(l.id); document.querySelector('.ta-mapa')?.scrollIntoView({block:'center'}); }}>Ver en el mapa</button>}
          {(l.latitud !== null || l.direccion) && <a className="tc-link" target="_blank" rel="noreferrer"
            href={'https://www.google.com/maps/dir/?api=1&destination=' + encodeURIComponent(l.latitud !== null ? l.latitud + ',' + l.longitud : l.direccion)}>
            <Icon name="place" size={16}/>Cómo llegar</a>}
        </div>
      </section>)}
      {!visibles?.length && <section className="tc-card"><p>No hay comercios para mostrar con esa búsqueda.</p></section>}
    </> : !error && <p role="status">Cargando comercios…</p>}
  </main>;
}
