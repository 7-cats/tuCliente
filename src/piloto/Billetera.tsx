import { useEffect, useState } from 'react';
import { MisSellos } from './MisSellos';
import { pedir, mensaje, pesos, type Billetera as Saldo, type Cuenta } from './api';
import { CanjesCliente } from './CanjesCliente';
import { Movimientos } from './Movimientos';

export function Billetera({ cuenta }: { cuenta: Cuenta }) {
  const [datos, setDatos] = useState<Saldo | null>(null);
  const [error, setError] = useState('');
  const [cambio, setCambio] = useState(0);
  useEffect(() => {
    let activa = true, pendiente = false;
    async function actualizar() {
      if (pendiente || document.hidden) return;
      pendiente = true;
      try {
        const d = await pedir<Saldo>('billetera');
        if (activa) { setDatos(d); setError(''); }
      } catch (e) { if (activa) setError(mensaje(e)); }
      finally { pendiente = false; }
    }
    void actualizar();
    const timer = window.setInterval(actualizar, 3000);
    document.addEventListener('visibilitychange', actualizar);
    window.addEventListener('focus', actualizar);
    return () => {
      activa = false; window.clearInterval(timer);
      document.removeEventListener('visibilitychange', actualizar); window.removeEventListener('focus', actualizar);
    };
  }, [cambio]);
  const avance = datos ? datos.saldo % datos.valorSello : 0;
  const sellos = datos ? Math.floor(datos.saldo / datos.valorSello) : 0;
  return <main className="tc-main tc-wallet">
    <p className="tc-label">{cuenta.nombre}{cuenta.dni && ' · DNI ' + cuenta.dni}</p><h1>Mi billetera</h1>
    {error && <p role="alert" className="tc-error">{error} El saldo se actualizará al reconectar.</p>}
    {datos ? <>
      <MisSellos cantidad={sellos} valor={datos.valorSello} saldo={datos.saldo}/>
      <CanjesCliente datos={datos} refrescar={() => setCambio(n => n + 1)}/>
      <section className="tc-card tc-progress"><h2>Tu próximo sello</h2>
        <progress max={datos.valorSello} value={avance} aria-label="Avance al próximo sello" />
        <p>Llevás <strong>{pesos(avance)}</strong> de {pesos(datos.valorSello)}. Te faltan {pesos(datos.valorSello - avance)}.</p>
      </section>
      <Movimientos items={datos.movimientos}/>
    </> : !error && <p role="status">Cargando tu saldo…</p>}
  </main>;
}
