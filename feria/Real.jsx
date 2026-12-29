import React, { useState, useEffect, useRef } from 'react';
import { createRoot } from 'react-dom/client';
import { Icon, Seal } from '../src/components/Icon';
import { Acciones, Eleccion, EncabezadoPuesto } from './Eleccion';
import { SelectorSellos } from './SelectorSellos';
import { AlertaTurnos } from './AlertaTurnos';
import { BeneficiosPuesto, DetalleBeneficio, EditorBeneficio } from './Beneficios';
import { EscanerPuesto } from './EscanerPuesto';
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
        <button className="cta" disabled={busy} onClick={visit}>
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
function Recibo({ s, retry }) {
  const [t, ...rest] = s.receipts;
  if (!t) return null;
  const visitor = s.role === 'Visitante';
  const detalle = visitor && s.history.find((mov) => mov.numero === t.id);
  return (
    <>
      <div role="status" className="notice receipt">
        <b>
          Turno #{t.id} · {s.shops[t.i].name}
        </b>
        {t.status === 'ok' ? (
          <>
            <strong>
              <Icon name="check" size={20} /> Confirmado.{' '}
              {t.paid ? (visitor ? 'Pagá ' : 'Cobrá ') + $(t.paid) + ' en el puesto.' : 'Canje completo.'}
            </strong>
            {t.promo && <span>{t.promo}</span>}
            {detalle && detalle.used > 0 && <span>Usaste {$(detalle.used)} en sellos.</span>}
            {detalle && detalle.credito > 0 && <span>Sumaste {$(detalle.credito)} de crédito.</span>}
          </>
        ) : (
          <>
            <span>Cancelado o vencido. Saldo sin cambios.</span>
            {retry && !s.closed && s.shops[t.i].active && (
              <button className="outline" onClick={() => retry(t.i)}>
                Volver a elegir
              </button>
            )}
          </>
        )}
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
function intencion(q) {
  if (q.want) return 'Promoción';
  return q.n ? fmt(q.n) : 'Sin canje';
}
function SeleccionEnEspera({ s, q, send, blocked }) {
  const [draft, edit] = useState(null);
  if (draft !== null)
    return (
      <div className="changeStamps">
        <SelectorSellos credit={s.credit} n={draft} onChange={edit} disabled={blocked} />
        <button
          className="cta"
          disabled={blocked || (!draft && !s.rate) || draft === q.n}
          onClick={() => send({ kind: 'select', i: q.i, id: q.id, n: draft, previous: q.n })}
        >
          Actualizar en caja
        </button>
        <button disabled={blocked} onClick={() => edit(null)}>
          Volver sin cambios
        </button>
      </div>
    );
  return (
    <div className="chosenStamps">
      <span role="status">
        {q.want
          ? (q.promo || s.shops[q.i].title) + ' · ' + fmt(q.n)
          : q.n
            ? fmt(q.n) + ' · −' + $(q.n * S)
            : 'Compra sin canje'}
      </span>
      {!q.want && s.credit >= S && (
        <button disabled={blocked} onClick={() => edit(q.n)}>
          <Icon name="edit" size={16} /> Cambiar cantidad
        </button>
      )}
    </div>
  );
}
function Turno({ s, q, send, blocked }) {
  const visitor = s.role === 'Visitante';
  const seconds = Math.max(0, Math.ceil((q.end - s.now) / 1000));
  return (
    <section className={'card stack turn ' + (visitor ? 'customerTurn' : 'cashTurn')}>
      <header>
        <h3>
          {visitor ? s.shops[q.i].name : q.name}
          {(!visitor || q.stage !== 'wait') && (
            <>
              {' '}
              · <span className="ticketNumber">#{q.id}</span>
            </>
          )}
        </h3>
        <small>
          <Icon name="clock" size={15} /> Vence en {Math.floor(seconds / 60)}:
          {String(seconds % 60).padStart(2, '0')}
        </small>
      </header>
      {q.stage === 'wait' ? (
        visitor ? (
          <>
            <div className="waiting" role="status">
              <b>Tu turno</b>
              <strong>#{q.id}</strong>
              <h2>Mostrá este número en caja</h2>
              <p>Cuando el puesto cargue la compra, revisala y confirmá acá.</p>
            </div>
            <SeleccionEnEspera key={q.id + '/' + q.n} s={s} q={q} send={send} blocked={blocked} />
          </>
        ) : (
          <Checkout key={q.id} s={s} i={s.i} q={q} send={send} blocked={blocked} />
        )
      ) : (
        <>
          <h3 role="status">{visitor ? 'Revisá la operación' : 'Esperando confirmación del visitante'}</h3>
          <Calc staff={!visitor} amount={q.price} n={q.n} credito={q.credito} promo={q.promo} rate={q.rate} />
          {visitor && (
            <button
              className="cta"
              disabled={blocked}
              onClick={() =>
                send({
                  kind: 'approve',
                  i: q.i,
                  id: q.id,
                  n: q.n,
                  ...(q.want && { offerId: q.offerId, revision: q.revision }),
                })
              }
            >
              {q.n ? 'Aprobar canje' : 'Confirmar compra'}
            </button>
          )}
        </>
      )}
      <button className="cancel" disabled={blocked} onClick={() => send({ kind: 'cancel', id: q.id })}>
        {visitor && q.stage === 'approve' ? 'Rechazar' : 'Cancelar turno'}
      </button>
    </section>
  );
}
function Puesto({ s, send, show, offline, busy }) {
  const [picked, pick] = useState(null);
  const q = s.queue.find((t) => t.id === picked) || s.queue[0],
    m = s.mine,
    p = s.shops[s.i];
  return (
    <div className="stack station">
      <EncabezadoPuesto s={s} i={s.i}>
        <button className="soft" onClick={() => show('qr')}>
          <Icon name="qr" /> Ver QR
        </button>
      </EncabezadoPuesto>
      <AlertaTurnos s={s} offline={offline} />
      <div className="pair">
        <section className="stack">
          {!q && <Recibo s={s} />}
          {q ? (
            <>
              {s.queue.length > 1 && (
                <div className="queue">
                  {s.queue.map((t) => (
                    <button key={t.id} aria-pressed={t === q} onClick={() => pick(t.id)}>
                      #{t.id} · {t.name} · {t.stage === 'wait' ? intencion(t) : 'Esperando'}
                    </button>
                  ))}
                </div>
              )}
              <Turno s={s} q={q} send={send} blocked={offline || busy} />
            </>
          ) : (
            <div className="card stack">
              <h2>
                {s.closed ? 'Edición cerrada' : !p.active ? 'Puesto en pausa' : 'Sin visitantes en fila'}
              </h2>
              {!s.closed && p.active && (
                <>
                  <p>
                    Mostrá el QR. Cuando el cliente envíe su compra, vas a ver el turno y los sellos que
                    eligió.
                  </p>
                  <QRCodeSVG className="qr" value={url(s.i)} size={228} marginSize={4} />
                </>
              )}
            </div>
          )}
          {q && <Recibo s={s} />}
        </section>
        <section className="card stack">
          <h2>Fin de semana {s.ed}</h2>
          {m && (
            <>
              {row('Compras registradas', m.visits)}
              {row('Ventas en dinero', $(m.paid))}
              {row('Aportes', $(m.aporte))}
              {row('Sellos aceptados', $(m.used))}
              <div className="calc">{row(m.neto < 0 ? 'A cobrar' : 'A pagar', $(Math.abs(m.neto)))}</div>
            </>
          )}
          <BeneficiosPuesto
            p={p}
            i={s.i}
            cerrado={s.closed || offline || busy}
            ocupado={!!s.queue.length}
            editar={m && ((b) => show('offer', b))}
          />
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
    [i, pick] = useState(asId() ?? 0),
    [scanned, scan] = useState(asId);
  const revision = useRef(0),
    blocked = useRef(false),
    edition = useRef(null),
    snapshot = useRef({}),
    reading = useRef(false);
  function show(name, beneficio) {
    snapshot.current = { ed: s?.ed, rate: s?.rate, beneficio };
    display(name);
  }
  function hide() {
    display('');
    error('');
  }
  function leaveShop() {
    scan(null);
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
  function visit() {
    run(async () => {
      const open = async () => {
        await api('feria/invitado', {});
      };
      if (navigator.locks) await navigator.locks.request('tucliente-feria-visita', open);
      else await open();
    }, true);
  }
  useEffect(() => {
    if (login) enter(login);
    else if (asId() !== null) visit();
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
    q = s?.queue[0],
    choosing = visitor && scanned !== null && !q;
  useEffect(() => {
    // Conservar el puesto al recargar la elección. Un turno activo siempre tiene prioridad.
    if (!s || scanned === null || (visitor && !q)) return;
    leaveShop();
    if (!visitor) error('Este QR es para visitantes. Abrilo en el celular del cliente.');
    else if (q.i !== scanned) error('Ya tenés un turno en otro puesto. Terminalo o cancelalo para cambiar.');
  }, [scanned, s, visitor, q]);
  useEffect(() => {
    if (visitor && q) {
      display('');
      window.scrollTo(0, 0);
    }
  }, [visitor, q?.stage, q?.id]);
  function send(a) {
    if (offline) return;
    run(async () => {
      await api('feria', {
        ...a,
        ed: modal ? snapshot.current.ed : s.ed,
        active: a.kind === 'active' ? !s.shops[a.i].active : undefined,
        previous: a.kind === 'rate' ? snapshot.current.rate : a.previous,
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
            <h2>Escaneá para sumar o usar sellos</h2>
            <p>Usalos en cualquiera de los 15 puestos.</p>
            <strong>DEMO DE FERIA · SIN VALOR REAL</strong>
          </section>
        ))}
      </div>
    );
  function open(j, beneficio) {
    pick(j);
    show(beneficio ? 'benefit' : 'join', beneficio);
  }
  function elegirCartel(j) {
    hide();
    pick(j);
    history.replaceState(null, '', url(j));
    scan(j);
    window.scrollTo(0, 0);
  }
  return (
    <>
      <div className="bar">
        <div className="shell top pilotTop">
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
            {choosing ? (
              <Eleccion
                s={s}
                i={scanned}
                send={send}
                blocked={busy || offline}
                wallet={() => {
                  hide();
                  leaveShop();
                }}
                login={() => show('login')}
              />
            ) : visitor ? (
              <>
                {q ? (
                  <Turno s={s} q={q} send={send} blocked={busy || offline} />
                ) : (
                  <Recibo s={s} retry={open} />
                )}
                {!q && !s.receipts.length && <Hero s={s} />}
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
                <div className="grid">
                  <div className="walletColumn">
                    <Wallet
                      turn={q?.id}
                      credit={s.credit}
                      history={() => show('history')}
                      closed={s.closed}
                      select={() =>
                        q
                          ? document.querySelector('.turn')?.scrollIntoView({ block: 'center' })
                          : show('scanner')
                      }
                    />
                    {s.guest && (
                      <aside className="guestSave">
                        <h3>No pierdas tus sellos</h3>
                        <p>
                          Tus sellos están vinculados a este navegador. Si borrás las cookies, perdés el
                          acceso. Creá una cuenta para conservarlos.
                        </p>
                        <div>
                          <button className="cta" onClick={() => show('save')}>
                            Crear una cuenta
                          </button>
                          <button onClick={() => show('login')}>Ya tengo cuenta</button>
                        </div>
                      </aside>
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
              <Puesto s={s} send={send} show={show} offline={offline} busy={busy} />
            )}
            <small className="note">Demo de feria · Datos ficticios · Sin valor real</small>
          </>
        )}
      </main>

      {s && modal && (
        <Dialog key={modal} close={hide}>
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
          {modal === 'scanner' &&
            visitor &&
            !q &&
            (s.closed ? (
              <p>La edición está cerrada.</p>
            ) : (
              <EscanerPuesto
                cantidad={s.shops.length}
                cartel={url}
                elegir={elegirCartel}
                manual={() => open(i)}
              />
            ))}
          {modal === 'benefit' && (
            <DetalleBeneficio
              i={i}
              p={s.shops[i]}
              elegido={snapshot.current.beneficio}
              credit={s.credit}
              volver={() => open(i)}
              bloqueado={busy || offline || s.closed || !!q}
              pedir={(b) =>
                send({ kind: 'join', i, intent: 'promo', n: b.cost, offerId: b.id, revision: b.revision })
              }
            />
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
              <Acciones
                key={i + '/' + s.credit + '/' + s.ed}
                s={s}
                i={i}
                send={send}
                blocked={busy || offline}
              />
            </>
          )}
          {modal === 'info' && (
            <>
              <h2>Cómo sumar y canjear</h2>
              <p>
                Escaneá el QR o elegí el puesto en el plano. Elegí cuántos sellos usar o dejá la cantidad en
                cero. Tocá «Enviar a caja». Podés cambiar la cantidad hasta que el puesto te pida confirmar.
              </p>
              <p>
                Cada sello descuenta $500.{' '}
                {s.rate
                  ? 'Sumás automáticamente el ' +
                    String((s.rate * 9) / 10).replace('.', ',') +
                    '% de lo que pagás después del descuento.'
                  : 'La acumulación está en pausa.'}{' '}
                El saldo se conserva entre ediciones.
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
                    {t.promo && <small>{t.promo}</small>}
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
              {!!s.queue.length && (
                <button className="cta" onClick={hide}>
                  Volver a caja · {s.queue.length === 1 ? 'Turno #' + q.id : s.queue.length + ' turnos'}
                </button>
              )}
              <p>QR público del puesto. Cada visitante puede sumar o usar sellos sin registrarse.</p>
              <a href={url(s.i)}>{url(s.i)}</a>
            </>
          )}
          {modal === 'offer' && s.mine && (
            <EditorBeneficio
              i={s.i}
              actual={snapshot.current.beneficio}
              guardar={send}
              ocupado={!!s.queue.length}
              bloqueado={busy || offline || s.closed || !s.shops[s.i].active}
            />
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
