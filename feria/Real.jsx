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
function Entry({ busy, enter }) {
  const [register, change] = useState(asId() !== null);
  return (
    <>
      <Hero />
      <form
        className="card stack entryForm"
        onSubmit={(e) => {
          e.preventDefault();
          enter(Object.fromEntries(new FormData(e.target)), register);
        }}
      >
        <h2>{asId() !== null ? 'Estás en el puesto ' + no(asId()) : 'Entrá a la feria'}</h2>
        <div className="seg">
          {['Tengo clave', 'Primera visita'].map((label, k) => (
            <button key={k} type="button" aria-pressed={register === !!k} onClick={() => change(!!k)}>
              {label}
            </button>
          ))}
        </div>
        {register ? (
          <>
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
              <input
                name="dni"
                inputMode="numeric"
                maxLength={10}
                placeholder="Usá un número inventado"
                required
              />
            </label>
          </>
        ) : (
          <label>
            Clave privada
            <input name="clave" type="password" required placeholder="Pegá tu clave o escaneá tu QR" />
          </label>
        )}
        <button disabled={busy} className="cta">
          {register ? 'Crear billetera' : 'Ingresar'}
        </button>
        <small>Prueba en red local. Usá solo datos inventados. Los sellos no tienen valor real.</small>
      </form>
    </>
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
          {visitor ? s.shops[q.i].name : q.name} · #{q.id}
        </h3>
        <small>Vence en {Math.max(0, Math.ceil((q.end - s.now) / 1000))} s</small>
      </header>
      {q.stage === 'wait' ? (
        visitor ? (
          <p>Ya estás en la fila. Esperá a que el puesto cargue tu compra.</p>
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
    [i, pick] = useState(asId() ?? 0),
    [key, save] = useState(null);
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
    if (e.status === 401) {
      set(null);
      display('');
      edition.current = null;
    }
    error(e.message);
  }
  async function refresh() {
    const seq = ++revision.current;
    reading.current = true;
    try {
      const data = await api('feria' + (edition.current ? '?ed=' + edition.current : ''));
      if (seq !== revision.current) return;
      if (s && (s.role !== data.role || s.i !== data.i || s.name !== data.name)) {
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
  async function run(fn) {
    if (blocked.current) return;
    blocked.current = true;
    revision.current++;
    reading.current = false;
    loading(true);
    error('');
    try {
      await fn();
      disconnect(false);
      await refresh();
    } catch (e) {
      failure(e);
      if (e.status === 409 && s) {
        display('');
        await refresh();
      }
    } finally {
      blocked.current = false;
      loading(false);
    }
  }
  function enter(data, register = false) {
    run(async () => {
      const clave = register ? (await api('feria/alta', data)).clave : data.clave.trim();
      if (register) save(clave);
      await api('ingresar', { clave });
      edition.current = null;
    });
  }
  useEffect(() => {
    if (login) enter({ clave: login });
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
    if (visitor && asId() !== null && !q && !key) show('join');
  }, [visitor, key]);
  useEffect(() => {
    if (visitor && q && !key) {
      display('');
      document.querySelector('.turn')?.scrollIntoView({ block: 'nearest' });
    }
  }, [visitor, q?.stage, key]);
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
            <strong>PRUEBA EN RED LOCAL · SIN VALOR REAL</strong>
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
              <small>{s.role}</small>
              <button
                className="tag"
                disabled={busy}
                onClick={() =>
                  run(async () => {
                    await api('salir', {});
                    save(null);
                    hide();
                    set(null);
                  })
                }
              >
                Salir
              </button>
            </>
          )}
        </div>
      </div>
      <main className="shell">
        {!modal && status}
        {s === undefined ? (
          <p>Cargando la feria…</p>
        ) : !s ? (
          <Entry busy={busy} enter={enter} />
        ) : (
          <>
            {visitor ? (
              <>
                <Hero s={s} />
                <div className="profile">
                  <button onClick={() => show('history')}>
                    <strong>{s.name[0]}</strong>Hola, {s.name}
                  </button>
                  <button onClick={() => show('info')}>¿Cómo funciona?</button>
                </div>
                {q ? <Turno s={s} q={q} send={send} /> : <Recibo s={s} />}
                <div className="grid">
                  <Wallet
                    credit={s.credit}
                    history={() => show('history')}
                    closed={s.closed}
                    select={() =>
                      q ? document.querySelector('.turn')?.scrollIntoView({ block: 'center' }) : open(i)
                    }
                  />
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
            <small className="note">Ensayo local · Datos ficticios · Sin valor real</small>
          </>
        )}
      </main>

      {key && (
        <Dialog close={() => save(null)}>
          <h2>Guardá tu clave privada</h2>
          <p>La vas a necesitar para volver a entrar a tu billetera. Guardala antes de continuar.</p>
          <code style={{ overflowWrap: 'anywhere' }}>{key}</code>
          <button className="cta" onClick={() => save(null)}>
            Ya la guardé
          </button>
        </Dialog>
      )}
      {s && modal && !key && (
        <Dialog close={hide}>
          {status}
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
              <p>
                Tu nombre aparece en la caja cuando avisás. Revisá el importe y los sellos antes de confirmar.
              </p>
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
