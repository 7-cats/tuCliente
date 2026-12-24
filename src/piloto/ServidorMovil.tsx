import { useState, type FormEvent } from 'react';
import { admiteRedLocal, cambiarServidor, servidorEditable, servidorPiloto } from './movil';

export function ServidorMovil() {
  const [url, setUrl] = useState(servidorPiloto);
  const [error, setError] = useState('');
  const [ocupado, setOcupado] = useState(false);
  if (!servidorEditable) return null;
  const actual = servidorPiloto();
  async function guardar(e: FormEvent) {
    e.preventDefault();
    setOcupado(true); setError('');
    try { await cambiarServidor(url); }
    catch (e) { setError(e instanceof Error ? e.message : 'No se pudo cambiar el servidor.'); }
    finally { setOcupado(false); }
  }
  return <details className="tc-access" open={!actual}>
    <summary style={{ overflowWrap: 'anywhere' }}>{actual ? 'Servidor · ' + actual : 'Configurar servidor'}</summary>
    <form onSubmit={guardar}>
      <label>Dirección del servidor
        <input type="url" inputMode="url" autoComplete="off" autoCapitalize="none" spellCheck={false}
          required value={url} placeholder={admiteRedLocal ? 'http://192.168.1.10:4174' : 'https://mi-servidor.com'}
          onChange={e => setUrl(e.target.value)} disabled={ocupado}/>
      </label>
      {admiteRedLocal && <small>Para probar con la computadora de caja, conectate a la misma red Wi-Fi y copiá la dirección del piloto.</small>}
      {error && <p className="tc-error" role="alert">{error}</p>}
      <button className="tc-secondary" disabled={ocupado || !url.trim() || actual === url.trim()}>
        {ocupado ? 'Guardando…' : 'Guardar servidor'}
      </button>
    </form>
  </details>;
}
