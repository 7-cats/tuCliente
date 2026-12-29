import { randomBytes } from 'node:crypto';
import { createRemoteJWKSet, customFetch, errors, jwtVerify } from 'jose';
import { ErrorApi, exigir } from '../server/error-api.mjs';

const emisores = ['https://accounts.google.com', 'accounts.google.com'];
// El destino es fijo. La credencial del navegador nunca indica de dónde traer las claves.
const certificados = new URL('https://www.googleapis.com/oauth2/v3/certs');
const duracion = 600_000;
const maxPendientes = 4096;
const aleatorio = () => randomBytes(32).toString('base64url');
const invalida = 'No pudimos verificar tu cuenta de Google. Volvé a intentarlo.';

export function crearGoogle({ clientId, obtenerCertificados } = {}) {
  if (clientId == null || clientId === '') return null;
  if (
    typeof clientId !== 'string' ||
    !/^\d{1,32}-[a-zA-Z0-9_-]{1,128}\.apps\.googleusercontent\.com$/.test(clientId)
  )
    throw Error('Configurá un ID de cliente web válido para Google.');
  const claves = createRemoteJWKSet(certificados, {
    timeoutDuration: 4000,
    [customFetch]: obtenerCertificados,
  });

  // Un solo proceso de API en el piloto. Al reiniciar se vuelven a generar los intentos pendientes.
  const pendientes = new Map();
  function iniciar(ahora, contexto) {
    for (const [id, intento] of pendientes) {
      if (intento.vence > +ahora && pendientes.size < maxPendientes) break;
      pendientes.delete(id);
    }
    const cookie = aleatorio(),
      nonce = aleatorio();
    pendientes.set(cookie, { nonce, contexto, vence: +ahora + duracion });
    return { cookie, nonce };
  }

  async function verificar(ahora, contexto, cookie, credential) {
    const intento = pendientes.get(cookie);
    // Consumir antes del primer await impide que dos solicitudes usen el mismo intento.
    pendientes.delete(cookie);
    exigir(intento && intento.vence > +ahora && intento.contexto === contexto, 401, invalida);
    exigir(
      typeof credential === 'string' && credential.length > 0 && credential.length <= 8192,
      401,
      invalida,
    );
    let datos;
    try {
      const { payload } = await jwtVerify(credential, claves, {
        algorithms: ['RS256'],
        issuer: emisores,
        audience: clientId,
        currentDate: new Date(+ahora),
        requiredClaims: ['exp', 'iat', 'sub', 'email', 'email_verified', 'nonce'],
      });
      datos = payload;
    } catch (e) {
      if (
        !(e instanceof errors.JOSEError) ||
        e instanceof errors.JWKSTimeout ||
        e.code === 'ERR_JOSE_GENERIC'
      )
        throw new ErrorApi(503, 'Google no está disponible en este momento. Volvé a intentarlo.');
      throw new ErrorApi(401, invalida);
    }
    exigir(
      datos.aud === clientId &&
        (datos.azp === undefined || datos.azp === clientId) &&
        datos.iat <= +ahora / 1000 + 60 &&
        datos.nonce === intento.nonce &&
        typeof datos.sub === 'string' &&
        /^[\x21-\x7e]{1,255}$/.test(datos.sub) &&
        datos.email_verified === true &&
        typeof datos.email === 'string' &&
        datos.email.length <= 254 &&
        /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(datos.email),
      401,
      invalida,
    );
    return { sub: datos.sub, email: datos.email.toLowerCase() };
  }
  return { clientId, iniciar, verificar };
}
