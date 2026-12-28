import React from 'react';
import { Icon, Seal } from '../src/components/Icon';
import { Product } from './arte';
import { fmt } from './App';
import { no, peso as $, S } from './modelo.mjs';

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
  const p = s.shops[i],
    n = Math.floor(s.credit / S);
  const join = (intent) => send({ kind: 'join', i, intent, want: intent === 'promo' });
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
      <h2>¿Qué querés hacer?</h2>
      <button
        className="choice earn"
        aria-label="Comprar y sumar sellos"
        aria-describedby="earnHint"
        disabled={blocked || !s.rate}
        onClick={() => join('earn')}
      >
        <span className="choiceIcon">
          <Seal ink={false} size={31} />
        </span>
        <span>
          <strong>Comprar y sumar sellos</strong>
          <small id="earnHint">
            {s.rate ? 'Sumás el ' + rate + '% de lo que pagás.' : 'La acumulación está en pausa.'}
          </small>
        </span>
        {!!s.rate && <Icon name="arrowRight" size={22} />}
      </button>
      <button
        className="choice redeem"
        aria-label="Usar sellos"
        aria-describedby="redeemHint"
        disabled={blocked || !n}
        onClick={() => join('redeem')}
      >
        <span className="choiceIcon">
          <Icon name="ticket" size={27} />
        </span>
        <span>
          <strong>Usar sellos</strong>
          <small id="redeemHint">
            {n
              ? 'Tenés ' + fmt(n) + ' para descontar hasta ' + $(n * S) + '.'
              : 'Te faltan ' + $(S - s.credit) + ' de crédito para el primer sello.'}
          </small>
        </span>
        {!!n && <Icon name="arrowRight" size={22} />}
      </button>
      <p className="choiceHint">
        Al elegir, avisamos al puesto. Vas a revisar el importe antes de confirmar.
      </p>
      {p.offer && (
        <button className="choice reward" disabled={blocked || n < p.cost} onClick={() => join('promo')}>
          <Icon name="gift" size={24} />
          <span>
            <small>Promoción del puesto</small>
            <strong>{p.title}</strong>
          </span>
          <b>
            {n >= p.cost ? 'Pedir por ' : ''}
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
      <Acciones s={s} i={i} send={send} blocked={blocked} />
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
