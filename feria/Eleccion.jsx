import React, { useState } from 'react';
import { Icon } from '../src/components/Icon';
import { SelectorSellos } from './SelectorSellos';
import { Product } from './arte';
import { fmt } from './App';
import { no, S } from './modelo.mjs';

export function EncabezadoPuesto({ s, i, children }) {
  const p = s.shops[i];
  return (
    <header className="shopHead">
      <div>
        <b className="shopLabel">
          Puesto {no(i)} · {p.type}
        </b>
        <h1>{p.name}</h1>
      </div>
      {children || <Product i={i} />}
    </header>
  );
}

export function Acciones({ s, i, send, blocked }) {
  const [n, setN] = useState(0);
  const p = s.shops[i];
  if (s.queue.length) return <p>Ya tenés un turno en curso.</p>;
  if (s.closed || !p.active)
    return (
      <p className="notice" role="status">
        {s.closed ? 'La edición está cerrada.' : 'Este puesto está en pausa.'} Podés consultar tu billetera.
      </p>
    );
  const rate = String((s.rate * 9) / 10).replace('.', ',');
  return (
    <section className="choices">
      <h2>Tu compra</h2>
      <p className="earnNote">
        {s.rate ? (
          <>
            Sumás <b>{rate}% de crédito</b> sobre lo que pagás en dinero, incluso si usás sellos.
          </>
        ) : (
          'La acumulación está en pausa. Podés canjear tus sellos.'
        )}
      </p>
      <SelectorSellos credit={s.credit} n={n} onChange={setN} disabled={blocked} />
      <button
        className="cta sendPurchase"
        disabled={blocked || (!n && !s.rate) || n * S > s.credit}
        onClick={() => send({ kind: 'join', i, n })}
      >
        Enviar a caja <Icon name="arrowRight" size={22} />
      </button>
      <p className="choiceHint">Vas a revisar el importe antes de confirmar.</p>
      {p.offer && !n && (
        <button
          className="reward"
          disabled={blocked || s.credit < p.cost * S}
          onClick={() => send({ kind: 'join', i, intent: 'promo', n: p.cost })}
        >
          <Icon name="gift" size={24} />
          <span>
            <small>Promoción del puesto</small>
            <strong>{p.title}</strong>
          </span>
          <b>
            {s.credit >= p.cost * S ? 'Pedir por ' : ''}
            {fmt(p.cost)}
          </b>
        </button>
      )}
    </section>
  );
}

export function Eleccion({ s, i, send, blocked, wallet, login }) {
  return (
    <div className="scan">
      <EncabezadoPuesto s={s} i={i} />
      <Acciones key={i + '/' + s.credit + '/' + s.ed} s={s} i={i} send={send} blocked={blocked} />
      <div className="scanLinks">
        <button onClick={wallet}>
          <Icon name="wallet" /> Ver mi billetera
        </button>
        {s.guest && <button onClick={login}>Ya tengo cuenta</button>}
      </div>
      {s.guest && (
        <small className="scanPrivacy">
          Podés seguir sin registrarte. Tu billetera queda vinculada a este navegador.
        </small>
      )}
    </div>
  );
}
