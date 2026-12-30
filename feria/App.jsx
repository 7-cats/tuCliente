import React, { useState, useEffect, useRef } from 'react';

import { Icon as I, Seal } from '../src/components/Icon';
import { QRCodeSVG } from 'qrcode.react';
import { leerPesos } from '../shared/credito.mjs';
import { initial, change, no, peso as $, S, balance, stats, monto } from './modelo.mjs';
import { Panorama } from './arte';
import { SelectorSellos } from './SelectorSellos';
import { EscanerPuesto } from './EscanerPuesto';
import { catalogoVisitante } from './progreso.mjs';
import {
  fmt,
  beneficios,
  EditorBeneficio,
  BeneficiosPuesto,
  ElegirBeneficios,
  FotoConProgreso,
  DetalleBeneficio,
} from './Beneficios';
const web = location.protocol.startsWith('http') && /\/feria-[a-f0-9]{20}\/$/.test(location.pathname),
  root = location.href.split('#')[0],
  key = 'feria-v1:' + root;
const read = (k, f) => {
  try {
    return JSON.parse(localStorage.getItem(key + k)) ?? f;
  } catch {
    return f;
  }
};
const write = (k, obj) => {
  try {
    localStorage.setItem(key + k, JSON.stringify(obj));
  } catch {
    if (k === 'data')
      throw Error('No hay espacio para guardar el ensayo en este navegador. Probá con una foto más chica.');
  }
};
const url = (i) => (web ? root + '#p' + no(i) : 'tuCliente · DEMO · Puesto ' + no(i));
const asId = () => (/^#p(0[1-9]|1[0-5])$/.test(location.hash) ? Number(location.hash.slice(2)) - 1 : null);
const colors = ['#f6d7be', '#cee3dc', '#f6e3ac', '#d9e1ec', '#ffe4af', '#dde4bf'];
const clean = (t) =>
  t
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
const row = (a, b) => (
  <div className="row">
    <span>{a}</span>
    <strong>{b}</strong>
  </div>
);
function Stamp({ j }) {
  return (
    <svg
      viewBox="0 0 84 84"
      className="stamp"
      style={{ transform: 'rotate(' + [-9, 6, -4, 9][j % 4] + 'deg)' }}
    >
      <circle cx="42" cy="42" r="37" fill="#ffdd9e" />
      {Array.from({ length: 24 }, (_, i) => (
        <circle
          key={i}
          cx={42 + 34 * Math.cos((i * Math.PI) / 12)}
          cy={42 + 34 * Math.sin((i * Math.PI) / 12)}
          r="6.4"
          fill="#ffdd9e"
        />
      ))}
      <circle
        cx="42"
        cy="42"
        r="33"
        fill="none"
        stroke="#87492c"
        strokeWidth="1.5"
        strokeDasharray="2.6 2.2"
      />
      <path d="M18 31H66M18 54H66" stroke="#87492c" />
      <g textAnchor="middle" fill="#69321d">
        <text x="42" y="26" fontSize="10" letterSpacing="1.4">
          FERIA
        </text>
        <text x="42" y="49" style={{ font: '650 20px Fredoka' }}>
          $500
        </text>
        <text x="42" y="67" fontSize="12">
          ✦ ✦ ✦
        </text>
      </g>
    </svg>
  );
}
function Dialog({ close, children }) {
  const ref = useRef();
  useEffect(() => {
    let el = ref.current;
    el.showModal();
    return () => el.close();
  }, []);
  return (
    <dialog
      aria-label="Detalle de feria"
      ref={ref}
      onCancel={close}
      onClick={(e) => {
        if (e.target === ref.current) close();
      }}
    >
      <section className="inner">
        <button className="close" aria-label="Cerrar" onClick={close}>
          <I name="x" />
        </button>
        {children}
      </section>
    </dialog>
  );
}
function MapView({ s, open }) {
  const [list, toggle] = useState(false),
    [query, search] = useState('');
  return (
    <section className="card map">
      <header>
        <h2>Los 15 puestos</h2>
        <div className="seg">
          {['Plano', 'Lista'].map((v, i) => (
            <button key={v} aria-pressed={list === !!i} onClick={() => toggle(!!i)}>
              <I name={i ? 'menu' : 'place'} size={16} />
              {v}
            </button>
          ))}
        </div>
      </header>
      {list ? (
        <>
          <input
            placeholder="Buscá por nombre, número o rubro"
            aria-label="Buscar puesto"
            value={query}
            onChange={(e) => search(e.target.value)}
          />
          <div className="list">
            {s.shops.map(
              (p, i) =>
                clean(p.name + ' ' + p.type + ' ' + no(i)).includes(clean(query)) && (
                  <button className="lineBtn" key={i} onClick={() => open(i)}>
                    <b>{no(i)}</b>
                    {p.name}
                    <small>{p.active ? p.type : 'En pausa'}</small>
                    <I name="arrowRight" size={16} />
                  </button>
                ),
            )}
            <p className="empty">No hay coincidencias.</p>
          </div>
        </>
      ) : (
        <>
          <div className="plan">
            <svg viewBox="0 0 680 315" preserveAspectRatio="none" aria-hidden="true">
              <rect width="680" height="315" fill="#e2edda" />
              <path d="M0 265Q63 289 119 318H0ZM583 -3H680V52Q616 47 583 -3" fill="#a8d6d5" />
              <g fill="none" stroke="#fffbec" strokeWidth="29" strokeLinejoin="round">
                <path d="M65 116H612V198H65ZM340 315V196M204 9V300M475 9V300" />
              </g>
              {Array.from({ length: 23 }, (_, i) => {
                let x = [32, 651, 93, 602][i % 4],
                  y = (i * 89) % 320;
                if (i % 4 > 1 && y < 278 && y > 31) return null;
                return (
                  <g key={i} transform={`translate(${x} ${y})`}>
                    <ellipse cx="4" cy="7" rx="14" ry="12" fill="#89aa834d" />
                    <circle r="14" fill={i % 2 ? '#80ad80' : '#92b87a'} />
                    <circle cx="-4" cy="-5" r="8.5" fill="#ffffff30" />
                    <path d="M0 15V-6M0 0L6 -4M0 5L-6 0" stroke="#447358" strokeWidth="2" fill="none" />
                  </g>
                );
              })}
            </svg>
            <div className="pins">
              {s.shops.map((p, i) => (
                <button
                  className="pin"
                  style={{
                    '--pin': p.active
                      ? ['#cd6349', '#35756b', '#c78b31', '#75649a', '#3c7790'][
                          (i + 2 * Math.floor(i / 5)) % 5
                        ]
                      : '#999',
                  }}
                  key={i}
                  aria-label={no(i) + ' ' + p.name}
                  onClick={() => open(i)}
                >
                  <span>{no(i)}</span>
                </button>
              ))}
            </div>
            <span className="entry">↑ Entrada</span>
          </div>
          <small className="note">
            <I name="place" size={15} />
            Tocá un puesto para ver sus beneficios.
          </small>
        </>
      )}
    </section>
  );
}
function Wallet({ credit, select, history, closed, turn }) {
  const n = Math.floor(credit / S);
  return (
    <section className="wallet">
      <header>
        <div className="walletHeading">
          <h2>Mis sellos</h2>
          <span className="stampCount" role="status" aria-atomic="true">
            {n.toLocaleString('es-AR')}
            <span className="readerOnly">{n === 1 ? ' sello disponible' : ' sellos disponibles'}</span>
          </span>
        </div>
        <button onClick={history}>
          <I name="clock" size={16} /> Movimientos
        </button>
      </header>
      <div className={n > 5 ? 'stamps stacked' : 'stamps'} aria-hidden="true">
        {Array.from({ length: 5 }, (_, j) =>
          j < n ? (
            <Stamp key={j} j={j} />
          ) : (
            <div key={j} className="future">
              <Seal size={32} ink={false} />
            </div>
          ),
        )}
      </div>
      <div className="row">
        <span>Para el próximo sello</span>
        <b>
          {$(credit % S)} de {$(S)}
        </b>
      </div>
      <div className="track">
        <div style={{ width: ((credit % S) / S) * 100 + '%' }} />
      </div>
      <div className="cut" />
      <button className="cta wide" disabled={closed} onClick={select}>
        <I name={turn ? 'ticket' : 'qr'} size={21} />
        {closed ? 'Edición cerrada' : turn ? 'Volver a mi turno #' + turn : 'Estoy en un puesto'}
      </button>
    </section>
  );
}
function Offers({ s, credit, open }) {
  const [all, toggle] = useState(false);
  const [soloCanjeables, filtrar] = useState(false);
  const live = catalogoVisitante(s.shops, credit);
  const canjeables = live.filter(({ falta }) => !falta);
  const hayFiltro = canjeables.length > 0 && canjeables.length < live.length;
  const visibles = soloCanjeables && hayFiltro ? canjeables : live;
  return (
    <section className="deals">
      <header>
        <h2>Beneficios de la feria</h2>
        {visibles.length > 4 && (
          <button aria-expanded={all} onClick={() => toggle(!all)}>
            {all ? 'Ver menos' : 'Ver más'} <I name={all ? 'arrowLeft' : 'arrowRight'} />
          </button>
        )}
      </header>
      {hayFiltro && (
        <div className="seg offerFilter" role="group" aria-label="Filtrar beneficios">
          <button aria-pressed={!soloCanjeables} onClick={() => filtrar(false)}>
            Todos ({live.length})
          </button>
          <button aria-pressed={soloCanjeables} onClick={() => filtrar(true)}>
            Con mis sellos ({canjeables.length})
          </button>
        </div>
      )}
      {!credit && live.length > 0 && !s.closed && (
        <small>Sumá crédito en cualquier puesto para canjear estos beneficios.</small>
      )}
      <div className="dealsGrid">
        {visibles.slice(0, all ? visibles.length : 4).map(({ i, shop, b, falta, porcentaje, mensaje }) => (
          <button key={i + '/' + b.id} className="deal" onClick={() => open(i, b)}>
            <div className="drawing" style={{ background: colors[i % 6] }}>
              <FotoConProgreso b={b} i={i} porcentaje={porcentaje} />
              <b>{fmt(b.cost)}</b>
            </div>
            <div className="desc">
              <small>
                {no(i)} · {shop.name}
              </small>
              <h3>{b.title}</h3>
              {falta ? (
                <span>{mensaje}</span>
              ) : (
                <span className="yes">
                  <I name="check" size={15} /> {s.closed ? 'Tenés los sellos' : 'Podés canjear'}
                </span>
              )}
            </div>
          </button>
        ))}
      </div>
      {!live.length && <p>Todavía no hay beneficios activos.</p>}
    </section>
  );
}
function Calc({ rate, amount, n, credito, promo, staff }) {
  const paid = amount - S * n,
    credit = credito ?? monto(paid, rate).credito;
  return (
    <div className="calc">
      {row(promo || 'Compra', $(amount))}
      {n > 0 && row(fmt(n), '−' + $(S * n))}
      {row(staff ? 'A cobrar en caja' : 'Pagás en el puesto', $(paid))}
      {credit > 0 && row(staff ? 'Crédito del cliente' : 'Sumás en tu billetera', '+' + $(credit))}
    </div>
  );
}
function Checkout({ s, i, q, send, blocked = false }) {
  const [price, set] = useState('');
  const p = s.shops[i],
    n = q.n ?? 0,
    offer = !!q.want,
    selected = offer && beneficios(p).find((b) => b.id === (q.offerId ?? 'feria')),
    title = q.promo || selected?.title;
  const discount = n * S,
    cash = offer ? discount : leerPesos(price) || 0;
  const available = q.available ?? Math.floor(balance(s, q.id) / S);
  const invalid = !cash || cash > 999999999;
  const exceeds = !invalid && cash < discount;
  const changed =
    offer &&
    (!selected?.offer || n !== selected.cost || (q.revision != null && q.revision !== selected.revision));
  const credit = invalid || exceeds ? 0 : monto(cash - discount, s.rate).credito;
  const overQuota = s.quota != null && credit > s.quota + discount;
  const dis = invalid || exceeds || n > available || (!n && !credit) || changed || overQuota;
  return (
    <div className="stack">
      <div className={'intent' + (n ? '' : ' earn')} role="status">
        <I name={offer ? 'gift' : 'ticket'} size={22} />
        <span>{offer ? 'Promoción · ' + title : n ? 'Usa ' + fmt(n) : 'Compra sin canje'}</span>
        {n > 0 && <b>{offer ? fmt(n) : '−' + $(discount)}</b>}
      </div>
      {!offer && (
        <>
          <label>
            {n ? 'Importe antes del descuento' : 'Importe de la compra'}
            <input
              placeholder={s.live ? '$ 0' : '$ 12.000'}
              inputMode="decimal"
              value={price}
              onChange={(e) => set(e.target.value)}
            />
          </label>
          {price && invalid && <small>Ingresá de $0,01 a $9.999.999,99.</small>}
          {exceeds && (
            <small className="warn" role="alert">
              El descuento supera el importe. Pedile al cliente que elija menos sellos en su celular.
            </small>
          )}
          {!s.rate && <small>Devolución en pausa. Solo canjes.</small>}
          {overQuota && (
            <small className="warn" role="alert">
              Esta compra otorga {$(credit)} de crédito. Con el canje incluido hay {$(s.quota + discount)}{' '}
              disponibles. Pedí al responsable que consulte una ampliación del cupo.
            </small>
          )}
        </>
      )}
      {n > available && <small role="alert">No hay suficientes sellos disponibles.</small>}
      {changed && (
        <small role="alert">El beneficio cambió. Cancelá el turno y pedí que lo elijan de nuevo.</small>
      )}
      {!dis && <Calc staff rate={s.rate} amount={cash} n={n} promo={offer ? title : ''} />}
      <button
        disabled={dis || blocked}
        className="cta"
        onClick={() =>
          send(
            {
              kind: 'request',
              i,
              id: q.id,
              price: cash,
              n,
              promo: offer,
              ...(offer && { offerId: selected.id, revision: selected.revision }),
            },
            'Enviado a la billetera',
          )
        }
      >
        Pedir confirmación
      </button>
    </div>
  );
}
function Stats({ s, ed, choose, send, modal }) {
  const st = s.summary ?? stats(s, ed);
  const operativo = s.live && s.role === 'Organización';
  function csv() {
    const lines = [
      ['Puesto', 'Nombre', 'Compras', 'Pagado ARS', 'Aporte ARS', 'Canjes ARS', 'Diferencia ARS'],
      ...st.rows.map((r) => [
        no(r.i),
        r.name,
        r.visits,
        ...[r.paid, r.aporte, r.used, r.neto].map((v) => (v / 100).toFixed(2).replace('.', ',')),
      ]),
    ];
    const a = document.createElement('a');
    a.href = URL.createObjectURL(
      new Blob(['\uFEFF' + lines.map((l) => l.join(';')).join('\r\n')], { type: 'text/csv' }),
    );
    a.download = 'Prueba-feria-' + ed + '.csv';
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }
  return (
    <div className="stack">
      <header className="wrap">
        <h1>Panel de la feria</h1>
        <select aria-label="Elegir edición" value={ed} onChange={(e) => choose(+e.target.value)}>
          {Array.from({ length: s.ed }, (_, i) => (
            <option key={i} value={i + 1}>
              Fin de semana {i + 1} · {s.closed || i + 1 !== s.ed ? 'Cerrado' : 'Abierto'}
            </option>
          ))}
        </select>
      </header>
      <div className="tiles">
        {[
          operativo ? ['Operaciones confirmadas', st.count] : ['Ventas registradas en dinero', $(st.paid)],
          ['Visitantes con actividad', st.people],
          ['En dos o más puestos', st.cross],
          ['Volvieron de otra edición', st.repeat],
        ].map(([l, v]) => (
          <div key={l} className="card">
            <small>{l}</small>
            <h2>{v}</h2>
          </div>
        ))}
      </div>
      <div className={operativo ? 'stack' : 'pair'}>
        {!operativo && (
          <section className="card stack">
            <h2>Actividad de la edición</h2>
            {row('Aportes', $(st.aporte))}
            {row('Sellos recibidos', $(st.used))}
            {st.fee > 0 && row('Comisiones del modelo anterior', $(st.fee))}
            {row('Variación de billeteras', $(st.credito - st.used))}
            <small>El saldo de los visitantes pasa al fin de semana siguiente.</small>
          </section>
        )}
        <section className="card stack">
          <h2>
            {ed !== s.ed ? 'Archivo del cierre' : s.closed ? 'Edición cerrada' : 'Operación de la feria'}
          </h2>
          {ed === s.ed && !s.closed && (
            <>
              <p>
                {s.shops.filter((p) => p.active).length} puestos activos · {s.pending ?? s.queue.length}{' '}
                turnos pendientes
              </p>
              <button className="soft" onClick={() => modal('rate')}>
                <I name="rules" />
                Aporte de prueba · {s.rate}%
              </button>
            </>
          )}
          {ed === s.ed && (
            <button className="cta" onClick={() => modal(s.closed ? 'next' : 'close')}>
              {s.closed ? 'Abrir otra edición' : 'Cerrar esta edición'}
            </button>
          )}
          {!operativo && (
            <button onClick={csv} className="outline">
              Descargar edición CSV
            </button>
          )}
          {(web || s.live) && (
            <button className="outline" onClick={() => window.open(root + '#carteles', '_blank', 'noopener')}>
              <I name="qr" />
              Carteles de los 15 puestos
            </button>
          )}
        </section>
      </div>
      <section className="card">
        <header>
          <h2>Detalle por puesto</h2>
          <small>{st.count ?? st.tx.length} operaciones</small>
        </header>
        {!operativo && (
          <small>
            La diferencia compara los aportes y los canjes de esta edición. La renovación se calcula por mes.
          </small>
        )}
        <div className="tableBox">
          <table>
            <thead>
              <tr>
                {[
                  'Puesto',
                  'Compras',
                  ...(operativo ? [] : ['Dinero', 'Aporte', 'Canjes', 'Neto']),
                  ...(ed === s.ed && !s.closed ? ['Estado'] : []),
                ].map((l) => (
                  <th key={l}>{l}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {st.rows.map((r) => (
                <tr key={r.i}>
                  <td>
                    {no(r.i)} · {r.name}
                  </td>
                  <td>{r.visits}</td>
                  {!operativo && (
                    <>
                      <td>{$(r.paid)}</td>
                      <td>{$(r.aporte)}</td>
                      <td>{$(r.used)}</td>
                      <td>{$(r.neto)}</td>
                    </>
                  )}
                  {ed === s.ed && !s.closed && (
                    <td>
                      {s.shops[r.i].unavailable ? (
                        <small>En pausa · Consultá a Seven Cats</small>
                      ) : (
                        <button
                          className="tag"
                          onClick={() =>
                            send({ kind: 'active', i: r.i }, r.active ? 'Puesto en pausa' : 'Puesto habilitado')
                          }
                        >
                          {r.active ? 'Pausar' : 'Activar'}
                        </button>
                      )}
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
      {!s.live && (
        <button className="outline" onClick={() => modal('reset')}>
          Reiniciar datos de prueba
        </button>
      )}
    </div>
  );
}
function App() {
  const [s, save] = useState(() => (web ? null : read('data', initial()))),
    [role, view] = useState(0),
    [id, person] = useState(() => read('id', 0)),
    [i, shop] = useState(() => asId() ?? 0),
    [modal, show] = useState(() => (asId() !== null ? 'join' : null)),
    [err, error] = useState(''),
    [msg, notify] = useState(''),
    [offline, fail] = useState(false),
    [busy, lock] = useState(false),
    [ed, edition] = useState(0),
    [newUser, create] = useState(() => asId() != null && read('id', null) == null),
    [n, setN] = useState(0),
    [picked, pick] = useState(null),
    [seleccion, elegir] = useState(null),
    [now, time] = useState(Date.now());
  const hide = () => {
    show(null);
    error('');
    if (location.hash) history.replaceState(null, '', root);
  };
  function go(k) {
    hide();
    notify('');
    view(k);
    edition(0);
    window.scrollTo(0, 0);
  }
  function open(j, beneficio) {
    shop(j);
    create(false);
    elegir(beneficio);
    show(beneficio ? 'benefit' : 'detail');
  }
  const put = (t) => save((old) => (!old || t.v > old.v ? t : old));
  useEffect(() => setN(0), [id, i, modal, newUser]);
  useEffect(() => {
    const refresh = async () => {
      try {
        if (web) {
          const r = await fetch('estado', { cache: 'no-store' });
          if (!r.ok) throw Error();
          put(await r.json());
        } else put(read('data', initial()));
        fail(false);
      } catch {
        fail(true);
      }
      time(Date.now());
    };
    refresh();
    const t = setInterval(refresh, 1500);
    function deep() {
      if (asId() !== null) {
        view(0);
        shop(asId());
        show('join');
      }
    }
    window.addEventListener('hashchange', deep);
    return () => {
      clearInterval(t);
      window.removeEventListener('hashchange', deep);
    };
  }, []);
  useEffect(() => {
    if (msg) {
      let t = setTimeout(() => notify(''), 3700);
      return () => clearTimeout(t);
    }
  }, [msg]);
  async function send(action, success) {
    if (!s || busy || offline) return;
    error('');
    lock(true);
    try {
      const event = { ...action, v: s.v };
      let nxt;
      if (web) {
        let r = await fetch('estado', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(event),
        });
        const result = await r.json();
        put(result.state);
        if (!r.ok) throw Error(result.message);
        nxt = result.state;
      } else {
        nxt = change(read('data', s), event);
        write('data', nxt);
        put(nxt);
      }
      if (action.kind === 'join') {
        let uid = action.alias !== undefined ? nxt.people.length - 1 : action.id;
        person(uid);
        write('id', uid);
        create(false);
      }
      if (action.kind === 'reset') {
        person(0);
        write('id', 0);
        edition(0);
        pick(null);
      }
      if (action.kind === 'next') edition(0);
      hide();
      if (['join', 'approve', 'cancel', 'next', 'close'].includes(action.kind)) window.scrollTo(0, 0);
      notify(['join', 'approve', 'cancel', 'request'].includes(action.kind) ? '' : success || 'Listo');
    } catch (e) {
      error(e instanceof TypeError ? 'Se cortó la conexión. Revisá el estado al volver.' : e.message);
    } finally {
      lock(false);
    }
  }
  useEffect(() => {
    if (!web && s && !busy) {
      let q = s.queue.find((x) => x.end <= now);
      if (q) send({ kind: 'expire', id: q.id }, 'Turno vencido');
    }
  }, [now]);
  useEffect(() => {
    if (role === 0 && !modal && s?.queue.some((z) => z.id === id && z.stage === 'approve'))
      document.querySelector('.turn')?.scrollIntoView({ block: 'nearest' });
  }, [s?.v, role, modal, id]);
  if (!s)
    return <p role="status">{offline ? 'Sin conexión con la feria. Reintentando…' : 'Abriendo feria…'}</p>;
  if (location.hash === '#carteles' && web)
    return (
      <div className="posters">
        <button className="cta" onClick={() => window.print()}>
          Imprimir los carteles
        </button>
        {s.shops.map((p, i) => (
          <section key={i}>
            <div className="brand">
              <b>
                <Seal size={26} ink={false} />
              </b>
              tuCliente
            </div>
            <small>FERIA DE ARTESANOS · PUESTO {no(i)}</small>
            <h1>{p.name}</h1>
            <QRCodeSVG value={url(i)} size={300} marginSize={4} />
            <h2>Escaneá para sumar sellos</h2>
            <p>Usalos en cualquiera de los 15 puestos.</p>
            <strong>PRUEBA EN RED LOCAL · SIN VALOR REAL</strong>
          </section>
        ))}
      </div>
    );
  const uid = s.people[id] ? id : 0,
    personName = s.people[uid],
    p = s.shops[i],
    credit = balance(s, uid),
    q = s.queue.find((z) => z.id === uid),
    queue = s.queue.filter((z) => z.i === i),
    current = queue.find((z) => z.id === picked) || queue[0],
    st = stats(s),
    mine = st.rows[i],
    response = s.responses[uid];
  const chooseVisitor = (u) => {
    person(u);
    write('id', u);
    create(false);
  };
  const pedir = (b) =>
    send(
      { kind: 'join', id: uid, i, want: true, n: b.cost, offerId: b.id, revision: b.revision },
      'Acercate al puesto para canjear',
    );
  const stop = (z) => (
    <button className="cancel" onClick={() => send({ kind: 'cancel', id: z.id }, 'Operación cancelada')}>
      {z.stage === 'approve' && role === 0 ? 'Rechazar' : 'Cancelar turno'}
    </button>
  );
  const wait = (z) => <small>Vence en {Math.max(0, Math.ceil((z.end - now) / 1000))} s</small>;
  const status = (
    <>
      {offline && (
        <p className="warn" role="alert">
          Sin conexión. Esperando al servidor…
        </p>
      )}
      {err && (
        <p className="warn" role="alert">
          {err}
        </p>
      )}
    </>
  );
  const pickShop = (
    <select aria-label="Puesto" value={i} onChange={(e) => shop(+e.target.value)}>
      {s.shops.map((x, j) => (
        <option value={j} key={j}>
          {no(j)} · {x.name}
          {x.active ? '' : ' · En pausa'}
        </option>
      ))}
    </select>
  );
  const visitors = (
    <select aria-label="Visitante de prueba" value={uid} onChange={(e) => chooseVisitor(+e.target.value)}>
      {s.people.map((x, j) => (
        <option value={j} key={j}>
          {x}
        </option>
      ))}
    </select>
  );
  const turn = q && (
    <section className="card stack turn">
      <header>
        <h2>{s.shops[q.i].name}</h2>
        {wait(q)}
      </header>
      {q.stage === 'wait' ? (
        <>
          <p>Ya estás en la fila, {personName}. Esperá a que el puesto cargue tu compra.</p>
          {q.n > 0 && row(q.want ? q.promo || s.shops[q.i].title : fmt(q.n), '−' + $(q.n * S))}
          <small>Para cambiar tu elección, cancelá este turno y volvé a avisar al puesto.</small>
          <button
            className="soft"
            onClick={() => {
              shop(q.i);
              pick(uid);
              go(1);
            }}
          >
            Simular la caja <I name="arrowRight" />
          </button>
        </>
      ) : (
        <>
          <h3>Confirmá la operación</h3>
          <Calc amount={q.price} n={q.n} promo={q.promo} rate={s.rate} />
          <button
            className="cta"
            disabled={offline || busy || q.end < now}
            onClick={() => send({ kind: 'approve', i: q.i, id: uid }, 'Confirmado en tu billetera')}
          >
            {q.n ? 'Aprobar canje' : 'Confirmar compra'}
          </button>
        </>
      )}
      {stop(q)}
    </section>
  );
  return (
    <>
      <div className="bar">
        <div className="shell top">
          <button className="brand" onClick={() => go(0)}>
            <b>
              <Seal ink={false} size={25} />
            </b>
            tuCliente
          </button>
          <nav>
            {['Visitante', 'Puesto', 'Organización'].map((l, k) => (
              <button key={k} aria-pressed={role === k} onClick={() => go(k)}>
                <I name={['wallet', 'store', 'network'][k]} />
                {l}
              </button>
            ))}
          </nav>
          <button className="mode" onClick={() => show('info')}>
            <span />
            Modo prueba <i>?</i>
          </button>
        </div>
      </div>
      <main className="shell">
        {!modal && status}
        {role === 0 && (
          <>
            <section className="hero">
              <Panorama />
              <div className="heroText">
                <b className="eyebrow">
                  <span />
                  Fin de semana {s.ed} · {s.closed ? 'Cerrado' : '15 puestos'}
                </b>
                <h1>Feria de artesanos</h1>
                <p>Sumá sellos en un puesto y usalos en otro.</p>
              </div>
            </section>
            <div className="profile">
              <button onClick={() => show('profile')}>
                <strong>{personName.slice(0, 1)}</strong> Hola, {personName} <span>⌄</span>
              </button>
              <button onClick={() => show('info')}>¿Cómo funciona?</button>
            </div>
            {turn}
            {!q && response && (
              <div className="notice" role="status">
                {s.shops[response.i].name} · {response.message}
              </div>
            )}
            <div className="grid">
              <Wallet
                credit={credit}
                history={() => show('history')}
                closed={s.closed}
                select={() => {
                  if (q) {
                    shop(q.i);
                    document.querySelector('.turn')?.scrollIntoView({ block: 'center' });
                  } else {
                    create(false);
                    show('scanner');
                  }
                }}
              />
              <MapView s={s} open={open} />
            </div>
            <Offers s={s} credit={credit} open={open} />
          </>
        )}
        {role === 1 && (
          <div className="stack">
            <header className="wrap">
              <h1>Caja del puesto</h1>
              {pickShop}
            </header>
            <div className="pair">
              <section className="card stack">
                <header>
                  <h2>{p.name}</h2>
                  <button className="soft" onClick={() => show('qr')}>
                    <I name="qr" /> Ver QR
                  </button>
                </header>
                {s.closed || !p.active ? (
                  <p>{s.closed ? 'Edición cerrada' : 'Puesto en pausa'}</p>
                ) : current ? (
                  <>
                    {queue.length > 1 && (
                      <div className="queue">
                        {queue.map((z) => (
                          <button aria-pressed={z === current} key={z.id} onClick={() => pick(z.id)}>
                            {s.people[z.id]}
                          </button>
                        ))}
                      </div>
                    )}
                    <header>
                      <h3>{s.people[current.id]}</h3>
                      {wait(current)}
                    </header>
                    {current.stage === 'wait' ? (
                      <Checkout
                        key={current.id + '-' + i + '-' + current.end}
                        s={s}
                        q={current}
                        i={i}
                        send={send}
                      />
                    ) : (
                      <>
                        <p>Esperando confirmación del visitante.</p>
                        <Calc
                          staff
                          amount={current.price}
                          n={current.n}
                          rate={s.rate}
                          promo={current.promo}
                        />
                        <button
                          className="cta"
                          onClick={() => {
                            chooseVisitor(current.id);
                            go(0);
                          }}
                        >
                          Ver como visitante
                        </button>
                      </>
                    )}
                    {stop(current)}
                  </>
                ) : (
                  <>
                    <div className="emptyBox">
                      <I name="users" size={34} />
                      <h3>Sin visitantes en fila</h3>
                      <p>Mostrá el QR o elegí un visitante de prueba.</p>
                    </div>
                    {visitors}
                    <button
                      disabled={!!q || !s.rate}
                      className="cta"
                      onClick={() => send({ kind: 'join', i, id: uid, n: 0 }, 'En la fila de ' + p.name)}
                    >
                      Atender a {personName}
                    </button>
                    {q && <small>Ya tiene turno en {s.shops[q.i].name}.</small>}
                    {!s.rate && (
                      <small>Solo canjes. Elegí los sellos desde la billetera del visitante.</small>
                    )}
                  </>
                )}
                {Object.entries(s.responses)
                  .filter(([, v]) => v.i === i)
                  .sort((a, b) => b[1].at - a[1].at)
                  .slice(0, 1)
                  .map(([id, x]) => (
                    <div key={id} className="notice">
                      {s.people[id]} · {x.message}
                    </div>
                  ))}
              </section>
              <section className="card stack">
                <h2>Fin de semana {s.ed}</h2>
                {row('Compras registradas', mine.visits)}
                {row('Dinero recibido', $(mine.paid))}
                {row('Aportes', $(mine.aporte))}
                {row('Sellos aceptados', $(mine.used))}
                <div className="calc">{row('Diferencia de la edición', $(mine.neto))}</div>
                <BeneficiosPuesto
                  p={p}
                  i={i}
                  cerrado={s.closed || busy || offline}
                  ocupado={!!queue.length}
                  editar={(b) => {
                    elegir(b);
                    show('offer');
                  }}
                />
              </section>
            </div>
            <section className="card stack">
              <h2>Últimas operaciones</h2>
              {st.tx
                .filter((t) => t.i === i)
                .reverse()
                .slice(0, 8)
                .map((t, k) => (
                  <div className="row" key={k}>
                    <div>
                      {s.people[t.id]}
                      <small>
                        {t.promo || 'Compra'} · Canje {$(t.used)}
                      </small>
                    </div>
                    <strong>{$(t.paid)} en dinero</strong>
                  </div>
                ))}
              {!mine.visits && <p>Todavía no hay ventas registradas.</p>}
            </section>
          </div>
        )}
        {role === 2 && (
          <Stats s={s} ed={ed <= s.ed && ed ? ed : s.ed} choose={edition} send={send} modal={show} />
        )}
        <footer>Simulación de TuCliente · Puestos y movimientos ficticios · Sin pagos reales</footer>
      </main>
      {msg && (
        <div className="toast" role="status">
          {msg}
        </div>
      )}
      {modal && (
        <Dialog close={hide} key={modal}>
          {modal === 'benefit' && (
            <DetalleBeneficio
              i={i}
              p={p}
              elegido={seleccion}
              credit={credit}
              pedir={pedir}
              volver={() => open(i)}
              bloqueado={s.closed || !!q || busy || offline}
            />
          )}
          {modal === 'detail' && (
            <>
              <small>
                Puesto {no(i)} · {p.type}
              </small>
              <h2>{p.name}</h2>
              {p.active && !s.closed && !q ? (
                <>
                  <ElegirBeneficios p={p} i={i} credit={credit} pedir={pedir} bloqueado={busy || offline} />
                  <button className="outline" onClick={() => show('join')}>
                    Estoy en este puesto
                  </button>
                </>
              ) : (
                <p>{s.closed ? 'Edición cerrada' : q ? 'Tenés un turno en curso.' : 'Puesto en pausa'}</p>
              )}
            </>
          )}
          {modal === 'scanner' &&
            (s.closed || q ? (
              <p>{q ? 'Tenés un turno en curso.' : 'Edición cerrada'}</p>
            ) : (
              <EscanerPuesto
                cantidad={s.shops.length}
                cartel={url}
                elegir={(j) => {
                  shop(j);
                  show('join');
                }}
                manual={() => show('join')}
              />
            ))}
          {modal === 'join' && (
            <form
              className="stack"
              onSubmit={(e) => {
                e.preventDefault();
                send(
                  newUser
                    ? { kind: 'join', i, alias: new FormData(e.target).get('alias'), n: 0 }
                    : { kind: 'join', i, id: uid, n },
                  'Turno registrado',
                );
              }}
            >
              <h2>Estoy en un puesto</h2>
              {pickShop}
              <div className="seg">
                <button type="button" aria-pressed={!newUser} onClick={() => create(false)}>
                  Ya tengo saldo
                </button>
                <button type="button" aria-pressed={newUser} onClick={() => create(true)}>
                  Primera visita
                </button>
              </div>
              {newUser ? (
                <label>
                  Alias de prueba
                  <input placeholder="Ej. Cielo" name="alias" required minLength="2" maxLength="32" />
                </label>
              ) : (
                <>
                  {visitors}
                  {!q && credit >= S && (
                    <SelectorSellos credit={credit} n={n} onChange={setN} disabled={busy || offline} />
                  )}
                </>
              )}
              {!s.rate && <small>Solo podés continuar si usás sellos.</small>}
              <p>Tu alias aparecerá en la caja. Confirmá el importe en tu pantalla antes de pagar.</p>
              <button
                className="cta"
                disabled={
                  !p.active ||
                  s.closed ||
                  busy ||
                  offline ||
                  (!newUser && (!!q || n * S > credit)) ||
                  (!s.rate && (newUser || !n))
                }
              >
                Avisar a {p.name}
              </button>
              {q && !newUser && <small>Ya hay un turno para este visitante.</small>}
              {(!p.active || s.closed) && <small>Este puesto no está atendiendo.</small>}
            </form>
          )}
          {modal === 'profile' && (
            <>
              <h2>Visitante de prueba</h2>
              {visitors}
              <button className="cta" onClick={hide}>
                Ver billetera
              </button>
              <button
                onClick={() => {
                  create(true);
                  show('join');
                }}
              >
                Registrar otra visita
              </button>
            </>
          )}
          {modal === 'history' && (
            <>
              <h2>Mis movimientos</h2>
              {row('Crédito total', $(credit))}
              {s.tx
                .filter((t) => t.id === uid)
                .reverse()
                .map((t, k) => (
                  <div key={k} className="row">
                    <div>
                      {s.shops[t.i].name}
                      <small>
                        Edición {t.ed} · {$(t.paid)} en dinero
                      </small>
                    </div>
                    <strong>
                      {t.used > 0 ? '−' + $(t.used) : ''}
                      {t.credito > 0 ? ' +' + $(t.credito) : ''}
                    </strong>
                  </div>
                ))}
            </>
          )}
          {modal === 'qr' && (
            <>
              <h2>{p.name}</h2>
              <small>Puesto {no(i)} · Código de prueba</small>
              {web ? (
                <>
                  <QRCodeSVG className="qr" value={url(i)} size={238} marginSize={4} />
                  <p>
                    Escaneá con la cámara de tu celular en la misma red. El código identifica el puesto, sin
                    mover saldo.
                  </p>
                  <a href={url(i)} target="_blank" rel="noreferrer">
                    Abrir enlace del puesto
                  </a>
                  <button className="outline" onClick={() => window.print()}>
                    Imprimir cartel
                  </button>
                </>
              ) : (
                <p>El QR para celulares se habilita al abrir la versión en red.</p>
              )}
              <button
                className="cta"
                onClick={() => {
                  go(0);
                  create(true);
                  show('join');
                }}
              >
                Simular escaneo
              </button>
            </>
          )}
          {modal === 'offer' && (
            <EditorBeneficio
              i={i}
              actual={seleccion}
              guardar={(a) => send(a, 'Beneficio guardado')}
              ocupado={!!queue.length}
              bloqueado={busy || offline || s.closed || !p.active}
            />
          )}
          {modal === 'info' && (
            <>
              <h2>Probá la feria</h2>
              <p>1. Elegí un puesto, indicá cuántos sellos querés usar y avisá con un alias ficticio.</p>
              <p>2. Pasá a «Puesto» para cargar el total antes del descuento.</p>
              <p>3. Volvé a «Visitante» para aprobar. Cada sello descuenta $500.</p>
              <p>
                En «Organización» podés cambiar el aporte de prueba y cerrar el fin de semana. El saldo se
                conserva para el próximo.
              </p>
              <small>
                Roles simulados. Usá solo alias de fantasía.{' '}
                {web
                  ? 'Los dispositivos conectados comparten el ensayo.'
                  : 'Los datos quedan en este navegador.'}
              </small>
              <button className="cta" onClick={hide}>
                Entendido
              </button>
            </>
          )}
          {modal === 'rate' && <Rate s={s} send={send} />}
          {['close', 'next', 'reset'].includes(modal) && (
            <>
              <h2>
                {modal === 'close'
                  ? '¿Cerrar el fin de semana?'
                  : modal === 'next'
                    ? '¿Abrir otra edición?'
                    : '¿Reiniciar la prueba?'}
              </h2>
              <p>
                {modal === 'reset'
                  ? 'Se reemplazan las ediciones, los alias y los movimientos del ensayo por los ejemplos originales.'
                  : modal === 'close'
                    ? 'Se congela el detalle de los 15 puestos. Los saldos siguen disponibles en la próxima edición. No se envía dinero.'
                    : 'Los 15 puestos conservan su estado, beneficios y aporte. Cada visitante mantiene su saldo.'}
              </p>
              <button
                className="cta"
                disabled={busy}
                onClick={() => send({ kind: modal }, 'Simulación actualizada')}
              >
                Confirmar
              </button>
              <button onClick={hide}>Volver</button>
            </>
          )}
          {status}
        </Dialog>
      )}
    </>
  );
}
function Rate({ s, send }) {
  const [r, set] = useState(s.rate),
    m = monto(1200000, r);
  return (
    <>
      <h2>Aporte de prueba</h2>
      <p>El aporte se calcula sobre el dinero que se paga después de descontar los sellos.</p>
      <label>
        Aporte del puesto · {r}%
        <input type="range" min="0" max="10" value={r} onChange={(e) => set(+e.target.value)} />
      </label>
      <div className="calc">
        {row('Ejemplo de compra', '$12.000')}
        <small>El porcentaje completo va al visitante. La tarifa del plan se calcula por separado.</small>
        {row('Para el visitante', $(m.credito))}
      </div>
      <button className="cta" onClick={() => send({ kind: 'rate', rate: r }, 'Aporte actualizado')}>
        Aplicar al ensayo
      </button>
    </>
  );
}
export { App, Wallet, Offers, MapView, Checkout, Dialog, Stats, Calc, Rate, row, fmt, asId };
