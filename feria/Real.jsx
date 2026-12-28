import React, { useState, useEffect, useRef } from 'react';
import { createRoot } from 'react-dom/client';
import { Seal } from '../src/components/Icon';
import { QRCodeSVG } from 'qrcode.react';
import { Wallet, Offers, MapView, Checkout, Dialog, Stats, Calc, Rate, row, fmt, asId } from './App';
import { Panorama } from './arte';
import { no, peso as $, S } from './modelo.mjs';

const url = (i) => location.origin + '/#p' + no(i);
function readKey() {
  const key = new URLSearchParams(location.hash.slice(1)).get('acceso');
  if (key) history.replaceState(null, '', '/');
  return key;
}
const login = readKey();
async function api(path, data) {
  const ctrl = new AbortController(),
    timeout = setTimeout(() => ctrl.abort(), 9000);
  try {
    const r = await fetch('/api/' + path, {
      signal: ctrl.signal,
      cache: 'no-store',
      ...(data
        ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) }
        : {}),
    });
    const result = await r.json();
    if (!r.ok) throw Object.assign(Error(result.error), { status: r.status });
    return result;
  } finally {
    clearTimeout(timeout);
  }
}
function Hero({ s }) {
  return (
    <section className="hero">
      <Panorama />
      <div className="heroText">
        <b className="eyebrow">
          <span />
          {s
            ? 'Fin de semana ' + s.ed + ' · ' + (s.closed ? 'Cerrado' : '15 puestos')
            : 'Ensayo · 15 puestos'}
        </b>
        <h1>Feria de artesanos</h1>
        <p>Sumá sellos en un puesto y usalos en otro.</p>
      </div>
    </section>
  );
}
function Login({ busy, enter }) {
  return (
    <form
      className="stack"
      onSubmit={(e) => {
        e.preventDefault();
        enter(new FormData(e.currentTarget).get('clave').trim());
      }}
    >
      <label>
        Clave privada
        <input
          name="clave"
          type="password"
          required
          placeholder="Pegá tu clave o escaneá tu QR"
          autoComplete="current-password"
        />
      </label>
      <button disabled={busy} className="outline">
        Ingresar
      </button>
    </form>
  );
}
function Entry({ busy, enter, visit }) {
  return (
    <>
      <Hero />
      <div className="card stack entryForm">
        <h2>Entrá a la feria</h2>
        <button className="cta" disabled={busy} onClick={() => visit(null)}>
          Continuar sin cuenta
        </button>
        <small>
          Podés sumar y canjear con este navegador. Si borrás las cookies o se vencen, perdés el acceso sin
          una cuenta.
        </small>
        <Login busy={busy} enter={enter} />
        <small>Ensayo con datos ficticios. Los sellos no tienen valor real.</small>
      </div>
    </>
  );
}
function nuevaClave() {
  return btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(24))))
    .replaceAll('+', '-')
    .replaceAll('/', '_');
}
function Guardar({ busy, register, credit, login }) {
  const [clave] = useState(nuevaClave);
  const [copied, mark] = useState(false);
  const ref = useRef(null);
  async function copy() {
    ref.current.select();
    try {
      await navigator.clipboard.writeText(clave);
      mark(true);
    } catch {
      ref.current.focus();
      ref.current.setSelectionRange(0, clave.length);
    }
  }
  return (
    <form
      className="stack"
      onSubmit={(e) => {
        e.preventDefault();
        register({ ...Object.fromEntries(new FormData(e.currentTarget)), clave });
      }}
    >
      <h2>Guardá tu billetera</h2>
      <p>Con una cuenta podés recuperar tus {$(credit)} de crédito y tus movimientos desde otro celular.</p>
      <label>
        Nombre de prueba
        <input
          name="nombre"
          autoComplete="off"
          maxLength={40}
          minLength={2}
          placeholder="Ej. Luna"
          required
        />
      </label>
      <label>
        DNI ficticio
        <input name="dni" inputMode="numeric" maxLength={10} placeholder="Usá un número inventado" required />
      </label>
      <label>
        Tu nueva clave privada
        <input className="privateKey" ref={ref} value={clave} readOnly onClick={(e) => e.target.select()} />
      </label>
      <button className="soft" type="button" onClick={copy}>
        {copied ? 'Clave copiada' : 'Copiar clave'}
      </button>
      <small>
        Guardala antes de continuar. Vas a necesitar esta clave para volver a entrar. No la compartas.
      </small>
      <label className="check">
        <input type="checkbox" required />
        Ya guardé mi clave
      </label>
      <button className="cta" disabled={busy}>
        Crear mi cuenta
      </button>
      <button type="button" onClick={login}>
        Ya tengo cuenta
      </button>
    </form>
  );
}
function Recibo({ s }) {
  const [t, ...rest] = s.receipts;
  if (!t) return null;
  return (
    <>
      <div role="status" className="notice">
        Turno {t.id} · {s.shops[t.i].name} ·{' '}
        {t.status === 'ok'
          ? 'Confirmado. ' + (t.paid ? 'A pagar en el puesto ' + $(t.paid) : 'Canje completo. Sin efectivo.')
          : 'Cancelado o vencido. Saldo sin cambios.'}
      </div>
      {rest.length > 0 && (
        <details>
          <summary>Turnos anteriores</summary>
          {rest.map((r) => (
            <div key={r.id}>
              {row('#' + r.id, r.status === 'ok' ? 'Confirmado · ' + $(r.paid) : 'Cancelado o vencido')}
            </div>
          ))}
        </details>
      )}
    </>
  );
}
function Turno({ s, q, send }) {
  const visitor = s.role === 'Visitante';
  return (
    <section className="card stack turn">
      <header>
        <h3>
          {visitor ? s.shops[q.i].name : q.name} · <span className="ticketNumber">#{q.id}</span>
        </h3>
        <small>Vence en {Math.max(0, Math.ceil((q.end - s.now) / 1000))} s</small>
      </header>
      {q.stage === 'wait' ? (
        visitor ? (
          <p>
            Decile al puesto tu número de turno. Cuando cargue la compra, revisá el importe y confirmá acá.
          </p>
        ) : (
          <Checkout key={q.id} s={s} i={s.i} q={q} send={send} />
        )
      ) : (
        <>
          <h3>{visitor ? 'Confirmá la operación' : 'Esperando confirmación del visitante'}</h3>
          <Calc amount={q.price} n={q.n} earn={q.earn} promo={q.promo} rate={q.rate} />
          {visitor && (
            <button className="cta" onClick={() => send({ kind: 'approve', i: q.i, id: q.id })}>
              {q.n ? 'Aprobar canje' : 'Confirmar compra'}
            </button>
          )}
        </>
      )}
      <button className="cancel" onClick={() => send({ kind: 'cancel', id: q.id })}>
        {visitor && q.stage === 'approve' ? 'Rechazar' : 'Cancelar turno'}
      </button>
    </section>
  );
}
function Puesto({ s, send, show }) {
  const [picked, pick] = useState(null);
  const q = s.queue.find((t) => t.id === picked) || s.queue[0],
    m = s.mine,
    p = s.shops[s.i];
  return (
    <div className="stack">
      <header className="wrap">
        <h1>{s.name}</h1>
        <button className="soft" onClick={() => show('qr')}>
          Ver QR
        </button>
      </header>
      <div className="pair">
        <section className="stack">
          {q ? (
            <>
              <div className="queue">
                {s.queue.map((t) => (
                  <button key={t.id} aria-pressed={t === q} onClick={() => pick(t.id)}>
                    #{t.id} · {t.name}
                  </button>
                ))}
              </div>
              <Turno s={s} q={q} send={send} />
            </>
          ) : (
            <div className="card stack">
              <h2>{s.closed ? 'Edición cerrada' : 'Sin visitantes en fila'}</h2>
              {!s.closed && (
                <>
                  <p>Mostrá este QR para que el visitante se anuncie con su celular.</p>
                  <QRCodeSVG className="qr" value={url(s.i)} size={228} marginSize={4} />
                </>
              )}
            </div>
          )}
          <Recibo s={s} />
        </section>
        <section className="card stack">
          <h2>Fin de semana {s.ed}</h2>
          {m && (
            <>
              {row('Compras registradas', m.visits)}
              {row('Dinero recibido', $(m.paid))}
              {row('Aportes', $(m.aporte))}
              {row('Sellos aceptados', $(m.used))}
              <div className="calc">{row(m.neto < 0 ? 'A cobrar' : 'A pagar', $(Math.abs(m.neto)))}</div>
            </>
          )}
          <h3>Beneficio del puesto</h3>
          {row(p.title, p.offer ? fmt(p.cost) : 'En pausa')}
          {m && (
            <button className="outline" disabled={s.closed} onClick={() => show('offer')}>
              Editar beneficio
            </button>
          )}
          <small>Pedí el pago en el puesto solo cuando veas la confirmación del turno correcto.</small>
        </section>
      </div>
    </div>
  );
}
function App() {
  const [s, set] = useState(),
    [err, error] = useState(''),
    [offline, disconnect] = useState(false),
    [busy, loading] = useState(false),
    [modal, display] = useState(''),
    [i, pick] = useState(asId() ?? 0);
  const revision = useRef(0),
    blocked = useRef(false),
    edition = useRef(null),
    snapshot = useRef({}),
    reading = useRef(false);
  function show(name) {
    snapshot.current = { ed: s?.ed, rate: s?.rate, rev: s?.shops[s.i]?.revision };
    display(name);
  }
  function hide() {
    display('');
    error('');
    if (asId() !== null) history.replaceState(null, '', '/');
  }
  function failure(e) {
    if (!e.status) {
      disconnect(true);
      return;
    }
    if (e.status === 401 && (!s || !s.guest)) {
      set(null);
      display('');
      edition.current = null;
    }
    error(e.message);
  }
  async function refresh(changing = false) {
    const seq = ++revision.current;
    reading.current = true;
    try {
      const data = await api('feria' + (edition.current ? '?ed=' + edition.current : ''));
      if (seq !== revision.current) return;
      if (
        !changing &&
        s &&
        (s.role !== data.role || s.i !== data.i || s.name !== data.name || s.guest !== data.guest)
      ) {
        location.reload();
        return;
      }
      set(data);
      disconnect(false);
    } catch (e) {
      if (seq !== revision.current) return;
      if (e.status === 401) {
        set(null);
        display('');
        edition.current = null;
        disconnect(false);
      } else failure(e);
    } finally {
      if (seq === revision.current) reading.current = false;
    }
  }
  async function run(fn, changing = false) {
    if (blocked.current) return;
    blocked.current = true;
    revision.current++;
    reading.current = false;
    loading(true);
    error('');
    try {
      await fn();
      disconnect(false);
      await refresh(changing);
    } catch (e) {
      failure(e);
      if (!s && e.status && e.status !== 401) await refresh();
      if (e.status === 409 && s && !changing) {
        display('');
        await refresh();
      }
    } finally {
      blocked.current = false;
      loading(false);
    }
  }
  function enter(clave) {
    run(async () => {
      await api('ingresar', { clave });
      edition.current = null;
      hide();
    }, true);
  }
  function register(data) {
    run(async () => {
      await api('feria/registrar', data);
      hide();
    }, true);
  }
  function visit(index) {
    run(async () => {
      const open = async () => {
        await api('feria/invitado', {});
        const wallet = await api('feria');
        if (index === null) return;
        // Consumir el enlace una vez. Actualizar la página no crea otro turno.
        history.replaceState(null, '', '/');
        if (wallet.role !== 'Visitante') {
          error('Este QR es para visitantes. Abrilo en el celular del cliente.');
          return;
        }
        if (wallet.queue.length) {
          if (wallet.queue[0].i !== index)
            error('Tenés otro turno en curso. Terminalo antes de cambiar de puesto.');
          return;
        }
        if (wallet.closed || !wallet.shops[index]?.active) {
          error('Este puesto no está atendiendo en este momento.');
          return;
        }
        await api('feria', { kind: 'join', i: index, ed: wallet.ed });
      };
      if (navigator.locks) await navigator.locks.request('tucliente-feria-visita', open);
      else await open();
    }, true);
  }
  useEffect(() => {
    if (login) enter(login);
    else if (asId() !== null) visit(asId());
    else refresh();
    const onHash = () => {
      if (location.hash) location.reload();
    };
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);
  useEffect(() => {
    if (s === null && !offline) return;
    const poll = () => {
      if (!blocked.current && !reading.current && !document.hidden) refresh();
    };
    const timer = setInterval(poll, s?.role === 'Organización' ? 4500 : 1800);
    document.addEventListener('visibilitychange', poll);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', poll);
    };
  }, [s?.role, s === null, offline]);
  const visitor = s?.role === 'Visitante',
    org = s?.role === 'Organización',
    q = s?.queue[0];
  useEffect(() => {
    if (visitor && q) {
      display('');
      document.querySelector('.turn')?.scrollIntoView({ block: 'nearest' });
    }
  }, [visitor, q?.stage]);
  function send(a) {
    if (offline) return;
    run(async () => {
      await api('feria', {
        ...a,
        ed: modal ? snapshot.current.ed : s.ed,
        active: a.kind === 'active' ? !s.shops[a.i].active : undefined,
        revision: a.kind === 'offer' ? snapshot.current.rev : s.shops[a.i]?.revision,
        previous: snapshot.current.rate,
      });
      hide();
      edition.current = null;
    });
  }
  const status = (
    <>
      {offline && (
        <div className="warn" role="alert">
          Sin conexión. Verificá el último turno al reconectar antes de volver a intentar.
        </div>
      )}
      {err && (
        <div className="warn" role="alert">
          {err}
        </div>
      )}
    </>
  );
  const p = s?.shops[i],
    m = s?.shops[s.i];
  if (org && location.hash === '#carteles')
    return (
      <div className="posters">
        <button className="cta" onClick={() => window.print()}>
          Imprimir los carteles
        </button>
        {s.shops.map((p, j) => (
          <section key={j}>
            <div className="brand">tuCliente</div>
            <small>FERIA DE ARTESANOS · PUESTO {no(j)}</small>
            <h1>{p.name}</h1>
            <QRCodeSVG value={url(j)} size={300} marginSize={4} />
            <h2>Escaneá para sumar sellos</h2>
            <p>Usalos en cualquiera de los 15 puestos.</p>
            <strong>DEMO DE FERIA · SIN VALOR REAL</strong>
          </section>
        ))}
      </div>
    );
  function open(j) {
    pick(j);
    show('join');
  }
  return (
    <>
      <div className="bar">
        <div className="shell top">
          <div className="brand liveBrand">
            <b>
              <Seal ink={false} size={25} />
            </b>
            tuCliente
          </div>
          {s && (
            <>
              <small>{s.guest ? 'Invitado' : s.role}</small>
              {s.guest ? (
                <button className="tag" onClick={() => show('save')}>
                  Crear cuenta
                </button>
              ) : (
                <button
                  className="tag"
                  disabled={busy}
                  onClick={() =>
                    run(async () => {
                      await api('salir', {});
                      hide();
                      set(null);
                    }, true)
                  }
                >
                  Salir
                </button>
              )}
            </>
          )}
        </div>
      </div>
      <main className="shell">
        {!modal && status}
        {s === undefined ? (
          <p>Cargando la feria…</p>
        ) : !s ? (
          <Entry busy={busy} enter={enter} visit={visit} />
        ) : (
          <>
            {visitor ? (
              <>
                <Hero s={s} />
                <div className="profile">
                  <button onClick={() => show('history')}>
                    {s.guest ? (
                      'Mi billetera'
                    ) : (
                      <>
                        <strong>{s.name[0]}</strong>Hola, {s.name}
                      </>
                    )}
                  </button>
                  <button onClick={() => show('info')}>¿Cómo funciona?</button>
                </div>
                {q ? <Turno s={s} q={q} send={send} /> : <Recibo s={s} />}
                <div className="grid">
                  <div className="walletColumn">
                    <Wallet
                      credit={s.credit}
                      history={() => show('history')}
                      closed={s.closed}
                      select={() =>
                        q ? document.querySelector('.turn')?.scrollIntoView({ block: 'center' }) : open(i)
                      }
                    />
                    {s.guest && (
                      <div className="guestSave">
                        <b>Tu saldo queda en este navegador</b>
                        <p>
                          Creá una cuenta antes de borrar las cookies o cambiar de navegador. Si la cookie
                          vence, también perdés el acceso como invitado.
                        </p>
                        <div>
                          <button onClick={() => show('save')}>Guardar mi billetera</button>
                          <button onClick={() => show('login')}>Ya tengo cuenta</button>
                        </div>
                      </div>
                    )}
                  </div>
                  <MapView s={s} open={open} />
                </div>
                <Offers s={s} credit={s.credit} open={open} />
              </>
            ) : org ? (
              <Stats
                s={s}
                ed={s.summary.ed}
                choose={(n) => {
                  edition.current = n === s.ed ? null : n;
                  refresh();
                }}
                send={send}
                modal={show}
              />
            ) : (
              <Puesto s={s} send={send} show={show} />
            )}
            <small className="note">Demo de feria · Datos ficticios · Sin valor real</small>
          </>
        )}
      </main>

      {s && modal && (
        <Dialog close={hide}>
          {status}
          {modal === 'save' && s.guest && (
            <Guardar busy={busy} credit={s.credit} register={register} login={() => show('login')} />
          )}
          {modal === 'login' && s.guest && (
            <>
              <h2>Entrar con mi cuenta</h2>
              <p>
                Tu saldo de invitado queda separado. Para volver a él en este navegador, salí de la cuenta.
              </p>
              {q ? (
                <p>Terminá o cancelá tu turno antes de cambiar de billetera.</p>
              ) : (
                <Login busy={busy} enter={enter} />
              )}
            </>
          )}
          {modal === 'join' && (
            <>
              <h2>Estoy en un puesto</h2>
              <select aria-label="Puesto" value={i} onChange={(e) => pick(+e.target.value)}>
                {s.shops.map((shop, j) => (
                  <option key={j} value={j}>
                    {no(j)} · {shop.name}
                  </option>
                ))}
              </select>
              <p>Decile tu número de turno a la caja. Revisá el importe y los sellos antes de confirmar.</p>
              {p.offer && row(p.title, fmt(p.cost))}
              {s.closed || !p.active || q ? (
                <p>{q ? 'Ya tenés un turno pendiente.' : 'El puesto no está atendiendo.'}</p>
              ) : (
                <>
                  <button
                    className="cta"
                    disabled={busy || offline}
                    onClick={() => send({ kind: 'join', i })}
                  >
                    Avisar a {p.name}
                  </button>
                  {p.offer && s.credit >= p.cost * S && (
                    <button className="outline" onClick={() => send({ kind: 'join', i, want: true })}>
                      Pedir {p.title}
                    </button>
                  )}
                </>
              )}
            </>
          )}
          {modal === 'info' && (
            <>
              <h2>Cómo sumar y canjear</h2>
              <p>
                Escaneá el QR del puesto o elegilo en el plano. Avisá que llegaste y acordá con la caja
                cuántos sellos usar.
              </p>
              <p>
                Cada sello descuenta $500. Si pedís sumar, recibís el{' '}
                {String((s.rate * 9) / 10).replace('.', ',')}% de lo que pagás en dinero. El saldo se conserva
                entre ediciones.
              </p>
              <button className="cta" onClick={hide}>
                Entendido
              </button>
            </>
          )}
          {modal === 'history' && (
            <>
              <h2>Mis movimientos</h2>
              {row('Crédito total', $(s.credit))}
              {s.history.map((t) => (
                <div className="row" key={t.numero}>
                  <div>
                    #{t.numero} · {s.shops[t.i].name}
                    <small>
                      Edición {t.ed} · {$(t.paid)} en dinero
                    </small>
                  </div>
                  <strong>
                    {t.used > 0 && '−' + $(t.used) + ' '}
                    {t.credito > 0 && '+' + $(t.credito)}
                  </strong>
                </div>
              ))}
            </>
          )}
          {modal === 'qr' && (
            <>
              <h2>{s.name}</h2>
              <QRCodeSVG className="qr" marginSize={4} value={url(s.i)} size={240} />
              <p>QR público del puesto. Cada visitante entra con su propia cuenta.</p>
              <a href={url(s.i)}>{url(s.i)}</a>
            </>
          )}
          {modal === 'offer' && (
            <form
              className="stack"
              onSubmit={(e) => {
                e.preventDefault();
                const d = new FormData(e.target);
                send({
                  kind: 'offer',
                  i: s.i,
                  title: d.get('title'),
                  cost: Number(d.get('cost')),
                  offer: d.has('offer'),
                });
              }}
            >
              <h2>Beneficio del puesto</h2>
              <label>
                Nombre
                <input name="title" defaultValue={m.title} required minLength="2" maxLength="32" />
              </label>
              <label>
                Precio en sellos
                <input type="number" defaultValue={m.cost} required min="1" max="50" name="cost" />
              </label>
              <label className="check">
                <input type="checkbox" name="offer" defaultChecked={m.offer} />
                Publicado en el catálogo
              </label>
              <button className="cta">Guardar cambios</button>
            </form>
          )}
          {modal === 'rate' && <Rate s={s} send={send} />}
          {['close', 'next'].includes(modal) && (
            <>
              <h2>{modal === 'close' ? '¿Cerrar esta edición?' : '¿Abrir la siguiente edición?'}</h2>
              <p>Se conservarán los saldos y el historial. El cierre del ensayo no mueve dinero.</p>
              <button className="cta" onClick={() => send({ kind: modal })}>
                Confirmar
              </button>
            </>
          )}
        </Dialog>
      )}
    </>
  );
}
createRoot(document.getElementById('app')).render(<App />);
