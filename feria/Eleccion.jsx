import React, { useState } from 'react';
import { Icon } from '../src/components/Icon';
import { SelectorSellos } from './SelectorSellos';
import { Product } from './arte';
import { ElegirBeneficios } from './Beneficios';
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
  const rate = p.canEarn === false && !n ? 0 : s.rate;
  return (
    <section className="choices">
      <h2>Tu compra</h2>
      <p className="earnNote">
        {rate ? (
          <>
            Sumás <b>{rate}% de crédito</b> sobre lo que pagás en dinero, incluso si usás sellos.
          </>
        ) : p.canEarn === false ? (
          'Este puesto agotó su cupo. Podés pedir un beneficio o usar sellos para habilitar crédito en tu compra.'
        ) : (
          'La acumulación está en pausa. Podés canjear tus sellos.'
        )}
      </p>
      <SelectorSellos credit={s.credit} n={n} onChange={setN} disabled={blocked} />
      <button
        className="cta sendPurchase"
        disabled={blocked || (!n && !rate) || n * S > s.credit}
        onClick={() => send({ kind: 'join', i, n })}
      >
        Enviar a caja <Icon name="arrowRight" size={22} />
      </button>
      <p className="choiceHint">Vas a revisar el importe antes de confirmar.</p>
      {!n && (
        <ElegirBeneficios
          p={p}
          i={i}
          credit={s.credit}
          bloqueado={blocked}
          pedir={(b) =>
            send({ kind: 'join', i, intent: 'promo', n: b.cost, offerId: b.id, revision: b.revision })
          }
        />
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
