import { useState, type FormEvent } from 'react';
import { mensaje, nuevoToken, pedir, type Socio } from './api';

type Props = { dni: string; volver: () => void; continuar: (cliente: Socio, clave: string | null) => void };

export function AltaCliente({ dni, volver, continuar }: Props) {
  const [nombre, setNombre] = useState(''), [apellido, setApellido] = useState('');
  const [clave] = useState(nuevoToken);
  const [error, setError] = useState(''), [guardando, setGuardando] = useState(false);
  async function guardar(e: FormEvent) {
    e.preventDefault();
    setGuardando(true); setError('');
    try {
      const alta = await pedir<{ cliente: Socio; entregarClave: boolean }>('clientes', { dni, nombre, apellido, clave });
      continuar(alta.cliente, alta.entregarClave ? clave : null);
    } catch (e) { setError(mensaje(e)); setGuardando(false); }
  }
  return <form onSubmit={guardar}><fieldset disabled={guardando}>
    <legend>Registrar cliente</legend>
    <p>El DNI <strong>{dni}</strong> todavía no está registrado.</p>
    <div className="tc-pair">
      <label>Nombre<input autoFocus autoComplete="off" required maxLength={98} value={nombre} onChange={e => setNombre(e.target.value)}/></label>
      <label>Apellido<input autoComplete="off" required maxLength={98} value={apellido} onChange={e => setApellido(e.target.value)}/></label>
    </div>
    {error && <p role="alert" className="tc-error">{error}</p>}
    <button className="tc-primary">{guardando ? 'Registrando…' : 'Dar de alta y continuar'}</button>
    <button type="button" className="tc-link" onClick={volver}>Corregir DNI</button>
  </fieldset></form>;
}
