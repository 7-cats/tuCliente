import React, { useEffect, useRef, useState } from 'react';
import { Icon } from '../src/components/Icon';
import { peso } from './modelo.mjs';

let biblioteca;
function cargarGoogle() {
  if (window.google?.accounts?.id) return Promise.resolve(window.google.accounts.id);
  if (biblioteca) return biblioteca;
  biblioteca = new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = 'https://accounts.google.com/gsi/client';
    script.async = true;
    const fallo = () => {
      clearTimeout(timer);
      biblioteca = null;
      script.remove();
      reject(new Error('Google no está disponible.'));
    };
    const timer = setTimeout(fallo, 10000);
    script.onload = () => {
      clearTimeout(timer);
      if (window.google?.accounts?.id) resolve(window.google.accounts.id);
      else fallo();
    };
    script.onerror = fallo;
    document.head.append(script);
  });
  return biblioteca;
}

function BotonGoogle({ modo, api, billetera, autenticar, busy }) {
  const lugar = useRef(null);
  const callback = useRef(autenticar);
  callback.current = autenticar;
  const [estado, cambiar] = useState('inicio');
  const [intento, renovar] = useState(0);
  useEffect(() => {
    let vigente = true,
      timer;
    const nodo = lugar.current;
    async function preparar() {
      cambiar('inicio');
      try {
        const { clientId, nonce } = await api('feria/google/iniciar', { modo, billetera });
        if (!vigente || !clientId) return;
        const google = await cargarGoogle();
        if (!vigente) return;
        const nuevo = () => {
          if (vigente) renovar((i) => i + 1);
        };
        google.initialize({
          client_id: clientId,
          nonce,
          ux_mode: 'popup',
          auto_select: false,
          callback: async ({ credential }) => {
            if (!vigente) return;
            clearTimeout(timer);
            await callback.current('google', { credential, modo });
            nuevo();
          },
        });
        google.renderButton(nodo, {
          type: 'standard',
          size: 'large',
          text: 'continue_with',
          locale: 'es',
          shape: 'pill',
          width: Math.min(
            400,
            Math.floor(
              nodo.parentElement.clientWidth -
                parseFloat(getComputedStyle(nodo.parentElement).paddingLeft) * 2,
            ),
          ),
        });
        cambiar('listo');
        timer = setTimeout(nuevo, 9 * 60000);
      } catch {
        if (vigente) cambiar('error');
      }
    }
    preparar();
    return () => {
      vigente = false;
      clearTimeout(timer);
      nodo.replaceChildren();
    };
  }, [modo, billetera, intento, api]);
  return (
    <>
      <div ref={lugar} className="googleButton" inert={busy ? '' : undefined} />
      {estado === 'error' && (
        <div className="authRetry">
          <small>Google no está disponible en este momento.</small>
          <button type="button" onClick={() => renovar((i) => i + 1)}>
            Reintentar con Google
          </button>
        </div>
      )}
    </>
  );
}

export function Acceso({ inicial = 'login', s, api, busy, autenticar, enter, visit, limpiar, aviso }) {
  const [modo, cambiar] = useState(inicial);
  const [ver, mostrar] = useState(false);
  const alta = modo === 'save',
    personal = modo === 'staff',
    vincular = modo === 'link';
  const migrar = s?.acceso === 'anterior';
  const inicio = !s && modo === 'login';
  const titulo = personal
    ? 'Acceso con código'
    : vincular
      ? 'Vincular Google'
      : migrar
        ? 'Actualizá tu acceso'
        : alta
          ? 'Creá tu cuenta'
          : inicio
            ? 'Entrá a la feria'
            : 'Ingresá a tu cuenta';
  const pendiente = s?.queue.length > 0 && !alta && !vincular;
  function elegir(next) {
    limpiar();
    mostrar(false);
    cambiar(next);
  }
  function enviar(e) {
    e.preventDefault();
    if (busy) return;
    const d = new FormData(e.currentTarget);
    if (personal) return enter(d.get('clave').trim());
    autenticar(alta ? 'registrar' : 'ingresar', {
      email: d.get('email').trim(),
      password: d.get('password'),
    });
  }
  return (
    <div className={s ? 'authFields' : 'authFields card entryForm'}>
      <h2>{titulo}</h2>
      {inicio && (
        <>
          <button className="cta" disabled={busy} onClick={visit}>
            Continuar sin cuenta
          </button>
          <small>
            Podés sumar y usar sellos como invitado. Si borrás las cookies, perdés el acceso a esa billetera.
          </small>
          <div className="authOr">o ingresá con tu cuenta</div>
        </>
      )}
      {migrar && <p>Conservás tus sellos y movimientos. Tu código anterior dejará de funcionar.</p>}
      {alta && s?.guest && (
        <p>Guardá {peso(s.credit)} de crédito y tus movimientos para entrar desde cualquier celular.</p>
      )}
      {vincular && (
        <p>
          Elegí la cuenta de Google que usa el mismo correo de tu billetera. También vas a poder seguir
          entrando con tu contraseña.
        </p>
      )}
      {s?.guest && modo === 'login' && !pendiente && (
        <small>
          Tu saldo de invitado queda separado. Para volver a él en este navegador, salí de la cuenta.
        </small>
      )}
      {aviso}
      {pendiente ? (
        <p>Terminá o cancelá tu turno antes de cambiar de billetera.</p>
      ) : personal ? (
        <form className="authFields" onSubmit={enviar}>
          <label>
            Código del puesto o de una cuenta anterior
            <input
              name="clave"
              type="password"
              required
              autoComplete="current-password"
              placeholder="Pegá tu código de acceso"
            />
          </label>
          <button disabled={busy} className="cta">
            Ingresar
          </button>
        </form>
      ) : (
        <>
          {window.isSecureContext && s?.googleDisponible !== false && (
            <BotonGoogle
              modo={vincular ? 'vincular' : alta ? 'guardar' : 'entrar'}
              api={api}
              billetera={s?.billetera}
              autenticar={autenticar}
              busy={busy}
            />
          )}
          {!vincular && (
            <form className="authFields" onSubmit={enviar} key={modo}>
              <label>
                Correo electrónico
                <input
                  type="email"
                  name="email"
                  placeholder="tu@correo.com"
                  required
                  autoComplete="username"
                  autoCapitalize="none"
                  spellCheck={false}
                  maxLength={254}
                />
              </label>
              <div>
                <label htmlFor="password">Contraseña</label>
                <div className="passwordField">
                  <input
                    id="password"
                    name="password"
                    type={ver ? 'text' : 'password'}
                    required
                    minLength={alta ? 10 : undefined}
                    maxLength={128}
                    autoComplete={alta ? 'new-password' : 'current-password'}
                    aria-describedby={alta ? 'ayudaClave' : undefined}
                  />
                  <button
                    type="button"
                    onClick={() => mostrar(!ver)}
                    aria-pressed={ver}
                    aria-label={ver ? 'Ocultar contraseña' : 'Mostrar contraseña'}
                  >
                    {ver ? 'Ocultar' : 'Mostrar'}
                  </button>
                </div>
                {alta && <small id="ayudaClave">Usá al menos 10 caracteres.</small>}
              </div>
              <button className={inicio ? 'outline' : 'cta'} disabled={busy}>
                {alta ? (migrar ? 'Actualizar acceso' : 'Crear mi cuenta') : 'Ingresar'}
              </button>
            </form>
          )}
        </>
      )}
      {!migrar && !vincular && (
        <div className="authLinks">
          <button disabled={busy} onClick={() => elegir(alta || personal ? 'login' : 'save')}>
            {personal ? 'Volver' : alta ? 'Ya tengo cuenta' : 'Crear una cuenta'}
          </button>
          {!personal && !alta && !pendiente && (
            <button disabled={busy} onClick={() => elegir('staff')}>
              <Icon name="store" size={17} /> Puestos y accesos anteriores
            </button>
          )}
        </div>
      )}
      {!s && <small>Ensayo con datos ficticios. Los sellos no tienen valor real.</small>}
    </div>
  );
}
