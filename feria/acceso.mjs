import { digest } from '../server/accesos.mjs';
import { exigir } from '../server/error-api.mjs';
import { registrarCorreo, ingresarCorreo, ingresarGoogle, cambiarCredenciales } from './cuentas.mjs';

// Detecta si otra pestaña cambió la billetera mientras estaba abierto el formulario.
// Por sí sola esta referencia no autoriza ninguna operación.
export const referencia = (actor) => (actor ? digest('billetera:' + actor.id) : null);

export const rutasAcceso = [
  '/api/feria/credenciales',
  '/api/feria/registrar',
  '/api/feria/ingresar',
  '/api/feria/google/iniciar',
  '/api/feria/google',
];

export async function acceso({ db, actor, ruta, datos, ahora, google, intento, token }) {
  if (ruta === '/api/feria/credenciales') return cambiarCredenciales(db, actor, datos, ahora, token);
  exigir(!actor?.local_id && !actor?.admin, 403, 'Esta opción es para visitantes.');
  exigir(
    (datos.billetera ?? null) === referencia(actor),
    409,
    'Cambió la billetera de este navegador. Recargá la página antes de continuar.',
  );
  if (ruta === '/api/feria/registrar') return registrarCorreo(db, actor, datos, ahora);
  if (ruta === '/api/feria/ingresar') return ingresarCorreo(db, actor, datos, ahora);

  const { modo } = datos;
  exigir(['entrar', 'guardar', 'vincular'].includes(modo), 400, 'Elegí cómo continuar con Google.');
  const contexto = JSON.stringify([modo, actor?.id ?? null, !!actor?.guest]);
  if (ruta === '/api/feria/google/iniciar') {
    if (!google) return { inicio: { clientId: null } };
    const { cookie, nonce } = google.iniciar(ahora, contexto);
    return { intento: cookie, inicio: { clientId: google.clientId, nonce } };
  }
  exigir(google, 503, 'Google no está configurado. Podés usar tu correo y contraseña.');
  const identidad = await google.verificar(ahora, contexto, intento, datos.credential);
  return ingresarGoogle(db, actor, identidad, ahora, modo);
}
