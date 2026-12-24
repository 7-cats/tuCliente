import { useEffect, useState, type FormEvent } from 'react';
import { Icon } from '../components/Icon';
import { calcularCredito, leerPesos } from '../../shared/credito.mjs';
import { ErrorRespuesta, horaCaja, mensaje, pedir, pesos, type Cuenta, type Historial, type Movimiento, type Socio } from './api';
import { AltaCliente } from './AltaCliente';
import { Movimientos } from './Movimientos';

export function Caja({ cuenta, visible }: { cuenta: Cuenta; visible: boolean }) {
  const [busqueda, setBusqueda] = useState(''), [socio, setSocio] = useState<Socio | null>(null);
  const [campo, setCampo] = useState<'dni' | 'nombre'>('dni');
  const [dniAlta, setDniAlta] = useState('');
  const [acceso, setAcceso] = useState<{ nombre: string; clave: string } | null>(null);
  const [tipo, setTipo] = useState('Ticket'), [numero, setNumero] = useState('');
  const [emision, setEmision] = useState(horaCaja), [importe, setImporte] = useState('');
  const [ocupada, setOcupada] = useState(false), [error, setError] = useState(''), [exito, setExito] = useState('');
  const [historial, setHistorial] = useState<Movimiento[] | null>(null), [errorLista, setErrorLista] = useState('');
  const [actualizacion, setActualizacion] = useState(0);
  const pagado = leerPesos(importe);
  const credito = pagado === null ? 0 : calcularCredito(pagado).credito;
  useEffect(() => {
    if (!visible) return;
    let activa = true;
    pedir<Historial>('caja').then(d => { if (activa) { setHistorial(d.movimientos); setErrorLista(''); } })
      .catch(e => { if (activa) setErrorLista(mensaje(e)); });
    return () => { activa = false; };
  }, [actualizacion, visible]);
  async function buscar(e: FormEvent) {
    e.preventDefault(); setOcupada(true); setError(''); setExito(''); setAcceso(null);
    try {
      setSocio(await pedir<Socio>('socio', { [campo]: busqueda }));
      if (!numero) setEmision(horaCaja());
    }
    catch (e) {
      if (campo === 'dni' && e instanceof ErrorRespuesta && e.status === 404) setDniAlta(busqueda.trim().replaceAll('.', ''));
      else setError(mensaje(e));
    }
    finally { setOcupada(false); }
  }
  async function acreditar(e: FormEvent) {
    e.preventDefault(); if (!socio || !pagado || !credito || ocupada) return;
    setError(''); setExito(''); setOcupada(true);
    try {
      const emitido = new Date(emision + '-03:00').toISOString();
      const result = await pedir<{ repetida: boolean; movimiento: Movimiento }>('compras', {
        clienteId: socio.clienteId, tipo, numero: Number(numero), pagado, emitido,
      });
      setExito((result.repetida ? 'Este ticket ya estaba acreditado. ' : 'Compra acreditada. ') +
        socio.nombre + ' recibió ' + pesos(result.movimiento.credito) + ' por ' + result.movimiento.ticket + '.');
      setActualizacion(n => n + 1); setSocio(null); setBusqueda(''); setNumero(''); setImporte(''); setEmision(horaCaja());
      setCampo('dni');
    } catch (e) { setError(mensaje(e)); }
    finally { setOcupada(false); }
  }
  const punto = String(cuenta.punto).padStart(5, '0');
  return <main className="tc-main">
    <p className="tc-label">{cuenta.local} · Punto de venta {punto}</p><h1>Acreditar compra</h1>
    <p className="tc-intro">Cargá el ticket cuando el cliente te pida sumar sellos.</p>
    {exito && <p role="status" className="tc-success"><Icon name="check"/>{exito}</p>}
    <div className="tc-layout"><div className="tc-card tc-form">
      <h2>Cliente</h2>
      {socio ? <div className="tc-member"><div><strong>{socio.nombre}</strong><small>DNI terminado en {socio.terminacionDni}</small></div>
        <button className="tc-link" disabled={ocupada} onClick={() => { setSocio(null); setAcceso(null); setExito(''); setError(''); }}>Cambiar</button></div> :
        dniAlta ? <AltaCliente dni={dniAlta} volver={() => setDniAlta('')} continuar={(cliente, clave) => {
          setDniAlta(''); setSocio(cliente);
          setAcceso(clave ? { nombre: cliente.nombre, clave } : null);
          setExito(clave ? 'Cliente registrado. Ya podés cargar el ticket.' : 'Este DNI ya tenía una cuenta. Confirmá el nombre antes de cargar el ticket.');
          if (!numero) setEmision(horaCaja());
        }}/> :
        <form onSubmit={buscar}>
          <label htmlFor="buscar-cliente">{campo === 'dni' ? 'DNI del cliente' : 'Nombre y apellido del cliente'}</label>
          <div className="tc-search"><input id="buscar-cliente" value={busqueda} onChange={e => { setBusqueda(e.target.value); setAcceso(null); setExito(''); }}
            inputMode={campo === 'dni' ? 'numeric' : 'text'} autoComplete="off" required maxLength={campo === 'dni' ? 12 : 100}
            placeholder={campo === 'dni' ? 'Ej. 32123456' : 'Ej. Luz Díaz'} disabled={ocupada}/>
            <button className="tc-secondary" disabled={ocupada}>Buscar</button></div>
          <div><button type="button" className="tc-link" disabled={ocupada} onClick={() => {
            setCampo(campo === 'dni' ? 'nombre' : 'dni'); setBusqueda(''); setError('');
          }}>{campo === 'dni' ? 'Buscar por nombre' : 'Buscar por DNI'}</button></div>
        </form>}
      {error && <p role="alert" className="tc-error">{error}</p>}
      {acceso && <details className="tc-access"><summary>Entregar clave de la billetera a {acceso.nombre}</summary>
        <label>Clave privada de la billetera<input readOnly value={acceso.clave} onFocus={e => e.target.select()}/></label>
        <small>El cliente puede guardarla para ingresar desde su celular.</small>
      </details>}
      {socio && <form onSubmit={acreditar}><fieldset disabled={ocupada}>
        <legend>Datos del ticket</legend>
        <div className="tc-pair"><label>Comprobante<select value={tipo} onChange={e => setTipo(e.target.value)}>
          {['Ticket', 'Factura A', 'Factura B', 'Factura C'].map(t => <option key={t}>{t}</option>)}</select></label>
          <label>Número del ticket<input inputMode="numeric" required pattern="[0-9]{1,8}" maxLength={8} placeholder="00000001" value={numero} onChange={e => setNumero(e.target.value)}/></label></div>
        <label>Emisión del ticket (hora argentina)<input type="datetime-local" step="1" required value={emision} onChange={e => setEmision(e.target.value)}/>
          <small>Copiá la fecha y la hora del ticket. El plazo para acreditarlo es de 24 horas.</small></label>
        <label>Importe pagado en dinero<input inputMode="decimal" required autoComplete="off" placeholder="Ej. 12.000,00" value={importe} onChange={e => setImporte(e.target.value)}/></label>
        {importe && !credito && <small>Ingresá un importe que genere crédito. Usá coma para los centavos.</small>}
        <div className="tc-preview"><span>Crédito para {socio.nombre}</span><strong>{pesos(credito)}</strong></div>
        <button className="tc-primary" disabled={!credito || Number(numero) < 1 || !emision}>{ocupada ? 'Acreditando…' : 'Acreditar ' + pesos(credito)}</button>
      </fieldset></form>}
    </div><aside>{historial && <Movimientos items={historial} caja/>}
      {errorLista && <p role="alert">{errorLista} <button className="tc-link" onClick={() => setActualizacion(n => n + 1)}>Reintentar</button></p>}
      {!historial && !errorLista && <p role="status">Cargando el historial…</p>}
    </aside></div>
  </main>;
}
