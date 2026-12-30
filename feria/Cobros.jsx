import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Icon } from '../src/components/Icon';
import { no, peso as money } from './modelo.mjs';
import { buscarTransferencia, centavos as cents, operacionValida } from './extracto.mjs';

const path = 'feria/cobros';
const normalize = (text) =>
  text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
const month = (period) =>
  new Date(period + '-01T12:00:00Z').toLocaleDateString('es-AR', {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  });
function nextStart(period) {
  const first = new Date(period + '-01T12:00:00Z');
  first.setUTCMonth(first.getUTCMonth() + 1);
  return first.toISOString().slice(0, 10);
}
const date = (day) =>
  new Date(day.slice(0, 10) + 'T12:00:00Z').toLocaleDateString('es-AR', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  });
const when = (iso) =>
  new Date(iso).toLocaleString('es-AR', {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'America/Argentina/Buenos_Aires',
  });
const planName = (plans, id) => plans.find((p) => p.id === id)?.name ?? id;
const applied = (o) => Math.min(o.charge, o.paid);
const review = (o) => o && (o.review || o.reported || o.claim);
const status = (o) => (o ? o.status : 'Sin activar');
const amount = (n) => (n / 100).toFixed(2).replace('.', ',');
const minus = (n) => (n ? '− ' : '') + money(n);
const observed = (o) =>
  (o?.payments ?? []).reduce((sum, p) => sum + (p.state === 'review' ? p.amount : 0), 0);
const requestId = () =>
  crypto.randomUUID?.() ??
  Array.from(crypto.getRandomValues(new Uint8Array(16)), (n) => n.toString(16).padStart(2, '0')).join('');
function save(file, text, type = 'text/plain') {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob(['\uFEFF' + text], { type: type + ';charset=utf-8' }));
  link.download = file;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}
function exportCsv(accounts, plans, period) {
  const quote = (x) => {
    const s = String(x);
    return '"' + (/^\s*[=+\-@]/.test(s) ? "'" : '') + s.replaceAll('"', '""') + '"';
  };
  const rows = [
    [
      'Puesto',
      'Comercio',
      'Plan',
      'Período',
      'Referencia',
      'Vencimiento',
      'Estado',
      'Cuota ARS',
      'Canjes no reutilizados ARS',
      'Saldo anterior ARS',
      'A cubrir ARS',
      'Pagos confirmados ARS',
      'Aplicado ARS',
      'Pendiente ARS',
      'En revisión ARS',
      'A favor ARS',
      'Próxima gestión',
    ],
    ...accounts.map(({ row, order: o, retained }) => [
      no(row.i),
      row.name,
      planName(plans, o?.plan ?? row.plan),
      o?.period ?? period,
      o?.ref ?? '',
      o?.dueDate ?? '',
      !o && row.orders.length ? 'Sin cuota' : status(o),
      ...(o
        ? [
            o.price,
            o.discount,
            o.carryIn,
            o.charge,
            o.paid,
            applied(o),
            o.remaining,
            observed(o),
            o.credit + retained,
          ].map(amount)
        : [...Array(8).fill(''), retained ? amount(retained) : '']),
      o?.follow?.date ?? '',
    ]),
  ];
  save(
    'TuCliente-cobros-' + period + '.csv',
    rows.map((r) => r.map(quote).join(';')).join('\r\n'),
    'text/csv',
  );
}

function Line({ label, children, total = false }) {
  return (
    <div className={total ? 'bill-total' : ''}>
      <dt>{label}</dt>
      <dd>{children}</dd>
    </div>
  );
}
function Breakdown({ o }) {
  return (
    <>
      <dl className="bill-lines">
        <Line label="Cuota del plan">{money(o.price)}</Line>
        {!o.first && <Line label="Canjes sin reutilizar">{minus(o.discount)}</Line>}
        {!!o.carryIn && <Line label="Saldo a favor anterior">{minus(o.carryIn)}</Line>}
        <Line label="Importe a cubrir" total>
          {money(o.charge)}
        </Line>
        <Line label="Pagos aplicados">{minus(applied(o))}</Line>
        <Line label="Falta pagar" total>
          {money(o.remaining)}
        </Line>
        {!!o.credit && <Line label="Saldo para futuras cuotas">{money(o.credit)}</Line>}
      </dl>
      {!o.first && (
        <details>
          <summary>Ver cálculo del mes anterior</summary>
          <dl className="bill-lines">
            <Line label="Crédito otorgado">{money(o.issued)}</Line>
            <Line label="Cupo vencido">{money(o.expired)}</Line>
            <Line label="Canjes recibidos">{money(o.used)}</Line>
            <Line label="Canjes reutilizados">{minus(o.reused)}</Line>
            <Line label="Descuento de este mes" total>
              {money(o.discount)}
            </Line>
          </dl>
        </details>
      )}
      <small>
        El cupo del plan vence al cerrar el mes. Los canjes sin reutilizar y el saldo a favor reducen tu
        próxima cuota.
      </small>
    </>
  );
}
function Badge({ o, ended = false }) {
  const tone = review(o)
    ? 'review'
    : o?.overdue
      ? 'late'
      : o?.remaining
        ? 'wait'
        : !o || o.status === 'Anulada'
          ? 'trial'
          : 'ok';
  return <span className={'bill-badge ' + tone}>{!o && ended ? 'Sin cuota' : status(o)}</span>;
}
function Metrics({ accounts, period }) {
  const orders = accounts.map((a) => a.order).filter((o) => o && o.status !== 'Anulada');
  const sum = (fn) => orders.reduce((n, o) => n + fn(o), 0);
  const charged = sum((o) => o.charge),
    received = sum(applied);
  const count = orders.filter((o) => o.remaining > 0).length;
  const reviews = orders.filter(review).length;
  const retained = accounts.reduce((sum, a) => sum + a.retained, 0);
  const past = orders.some((o) => o.period < period);
  return (
    <div className="bill-metrics">
      {[
        [
          'wallet',
          'Cobros aplicados',
          received,
          charged
            ? Math.round((received * 100) / charged) + '% de ' + money(charged)
            : 'Sin importe a cubrir',
        ],
        [
          'clock',
          'Por cobrar',
          sum((o) => o.remaining),
          past ? 'Incluye cuotas de meses anteriores' : count + ' de ' + orders.length + ' por cubrir',
        ],
        [
          'search',
          'En revisión',
          sum(observed),
          reviews === 1 ? '1 cuenta por revisar' : reviews + ' cuentas por revisar',
        ],
        ['gift', 'A favor', sum((o) => o.credit) + retained, 'Para futuras cuotas'],
      ].map(([icon, label, n, hint], i) => (
        <div key={label}>
          <strong>
            <Icon name={icon} size={17} />
            {label}
          </strong>
          <b>{i === 2 && reviews && !n ? 'Sin importe' : money(n)}</b>
          <small>{hint}</small>
          {!i && charged > 0 && (
            <progress value={received} max={charged} aria-label="Proporción de cobros aplicados" />
          )}
        </div>
      ))}
    </div>
  );
}

const filters = {
  Todas: () => true,
  'Revisar hoy': (o, today) =>
    review(o) || (o?.remaining > 0 && (o.follow ? o.follow.date <= today : o.dueDate <= today)),
  'Por cobrar': (o) => o?.remaining > 0,
  'En revisión': review,
  Seguimiento: (o) => o?.remaining > 0 && o.follow,
  Vencidas: (o) => o?.remaining > 0 && o.overdue,
  Cubiertas: (o) => o && o.status !== 'Anulada' && !o.remaining,
  'A favor': (o, today, retained) => o?.credit > 0 || retained > 0,
  'Sin cuota': (o) => !o,
};
const nextAction = (o) => o.follow?.date ?? o.dueDate;
function Accounts({ list, chosen, filter, setFilter, query, setQuery, select, today, plans }) {
  return (
    <section className="bill-list">
      <div className="bill-pad">
        <div className="bill-flex">
          <h3>{list.length === 1 ? '1 comercio' : list.length + ' comercios'}</h3>
          <input
            aria-label="Buscar comercio o referencia"
            type="search"
            placeholder="Comercio o referencia"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>
        <div className="bill-filters">
          {Object.keys(filters).map((f) => (
            <button key={f} aria-pressed={filter === f} onClick={() => setFilter(f)}>
              {f}
            </button>
          ))}
        </div>
      </div>
      <div className="bill-entry bill-labels" aria-hidden="true">
        <span>Comercio</span>
        <span className="bill-charge">A cubrir</span>
        <span className="bill-paid">Aplicado</span>
        <span>Resta</span>
        <span>Estado</span>
        <span />
      </div>
      {list.map(({ row, order: o, retained }) => (
        <button
          key={row.i}
          className="bill-entry"
          data-shop={row.i}
          aria-label={'Ver cuenta de ' + row.name}
          aria-current={row.i === chosen}
          onClick={() => select(row.i)}
        >
          <span className="bill-shop">
            <b>{no(row.i)}</b>
            <span>
              <strong>{row.name}</strong>
              <small>{planName(plans, o?.plan ?? row.plan)}</small>
              {!!retained && <small>{money(retained)} a favor</small>}
              {o?.follow && o.remaining > 0 && (
                <small className="bill-call">
                  {o.follow.date <= today ? 'Revisar hoy' : date(o.follow.date)}
                </small>
              )}
            </span>
          </span>
          <span className="bill-charge">{o ? money(o.charge) : '—'}</span>
          <span className="bill-paid">{o ? money(applied(o)) : '—'}</span>
          <b>{o ? money(o.remaining) : '—'}</b>
          <Badge o={o} ended={row.orders.length > 0} />
          <Icon name="arrowRight" size={15} />
        </button>
      ))}
      {!list.length && (
        <div className="bill-empty">
          No hay cuentas con ese filtro.
          <button
            className="soft"
            onClick={() => {
              setFilter('Todas');
              setQuery('');
            }}
          >
            Ver todos los comercios
          </button>
        </div>
      )}
    </section>
  );
}

function History({ o, admin }) {
  const events = o.events.filter((e) => admin || !e.internal).sort((a, b) => b.at.localeCompare(a.at));
  return (
    <section className="bill-block">
      <h3>Movimientos</h3>
      {!events.length && <small>Sin movimientos registrados.</small>}
      {events.map((e, i) => (
        <div className="bill-event" key={e.at + '-' + i}>
          <span>
            <Icon name={e.internal ? 'chat' : e.kind === 'payment' ? 'wallet' : 'receipt'} size={17} />
          </span>
          <div>
            <strong>{e.text}</strong>
            <small>
              {when(e.at)}
              {e.detail ? ' · ' + e.detail : ''}
            </small>
            {e.internal && <small className="bill-private">Solo Seven Cats</small>}
          </div>
          {e.amount != null && <b>{money(e.amount)}</b>}
        </div>
      ))}
    </section>
  );
}

function Payments({ o, active, open }) {
  if (!o.payments?.length) return null;
  const labels = { review: 'En revisión', applied: 'Aplicada', rejected: 'Rechazada', reversed: 'Revertida' };
  return (
    <section className="bill-block">
      <h3>Transferencias</h3>
      {o.payments.map((p) => (
        <div key={p.id} className="bill-payment">
          <div className="bill-flex">
            <strong>{p.id}</strong>
            <b>{money(p.amount)}</b>
          </div>
          <small>
            {date(p.date)} · {labels[p.state]}
          </small>
          {active && p.state === 'review' && (
            <div className="bill-actions">
              <button className="soft" onClick={() => open('verify', p)}>
                Confirmar acreditación
              </button>
              <button className="bill-link bill-risk" onClick={() => open('reject', p)}>
                Rechazar transferencia
              </button>
            </div>
          )}
          {active && p.state === 'applied' && (
            <button className="bill-link bill-risk" onClick={() => open('reverse', p)}>
              Revertir transferencia
            </button>
          )}
        </div>
      ))}
    </section>
  );
}

function CopyReference({ reference }) {
  const [label, setLabel] = useState('Copiar referencia');
  async function copy() {
    try {
      await navigator.clipboard.writeText(reference);
      setLabel('Referencia copiada');
    } catch {
      setLabel('Seleccioná la referencia para copiarla');
    }
  }
  return (
    <button className="bill-link" aria-live="polite" onClick={copy}>
      {label}
    </button>
  );
}
function Balance({ row, o, admin, active, open, previous }) {
  const hasDebt = o.remaining > 0,
    pending = review(o);
  const paused = active && row.suspended;
  return (
    <div className={'bill-balance ' + (!hasDebt ? 'ok' : paused || o.overdue ? 'late' : '')}>
      <div className="bill-flex">
        <b>{hasDebt ? 'Pendiente de pago' : 'Total a pagar'}</b>
        <Badge o={o} />
      </div>
      <div className="bill-amount">{money(o.remaining)}</div>
      <small>
        {o.overdue ? 'Venció el ' : 'Vencimiento el '}
        {date(o.dueDate)} · <span className="bill-ref">{o.ref}</span>
      </small>
      {hasDebt && active && (
        <p>
          {previous
            ? 'Se pausó la renovación. Una vez cubierta esta cuota, Seven Cats podrá reactivar la membresía.'
            : o.first
              ? 'La primera cuota debe estar cubierta para participar.'
              : paused || o.overdue
                ? 'La participación está pausada. Completá el pago para regularizar la cuenta.'
                : 'Cupo habilitado de ' +
                  money(o.available) +
                  '. Al completar el pago se libera el resto del cupo mensual.'}
        </p>
      )}
      {!hasDebt && (
        <p>
          {o.credit
            ? 'Se conservan ' + money(o.credit) + ' a favor para las próximas cuotas.'
            : 'La cuota de este mes está cubierta.'}
        </p>
      )}
      {o.claim ? (
        <p role="status" className="bill-review">
          Diferencia en revisión.{' '}
          {admin
            ? 'Respondé el reclamo antes de registrar un pago.'
            : 'Seven Cats va a responder en los movimientos de esta cuota.'}
        </p>
      ) : (
        pending && (
          <p role="status" className="bill-review">
            {o.reported ? 'Aviso de pago recibido. ' : 'Transferencia en revisión. '}
            {admin
              ? 'Verificá el extracto antes de reclamar.'
              : 'Esperá la verificación antes de volver a informar un pago.'}
          </p>
        )
      )}
      {active && hasDebt && admin && (
        <>
          {o.claim && (
            <button className="cta" onClick={() => open('resolve')}>
              <Icon name="chat" />
              Responder reclamo
            </button>
          )}
          {!o.claim && !observed(o) && (
            <button className="cta" onClick={() => open('payment')}>
              <Icon name="wallet" />
              Registrar transferencia
            </button>
          )}
          {o.reported && !observed(o) && (
            <button className="outline" onClick={() => open('dismiss')}>
              Cerrar aviso
            </button>
          )}
          {!pending && (
            <button className="outline" onClick={() => open('reminder')}>
              <Icon name="mail" />
              Preparar recordatorio
            </button>
          )}
        </>
      )}
      {active && hasDebt && !admin && !pending && (
        <>
          <small>
            Ensayo sin transferencias reales. Si ya hiciste un pago de prueba, informá la referencia para que
            Seven Cats lo verifique.
          </small>
          <button className="cta" onClick={() => open('report')}>
            <Icon name="receipt" />
            Informar pago
          </button>
          <button className="outline" onClick={() => open('claim')}>
            <Icon name="chat" />
            Reclamar una diferencia
          </button>
          <CopyReference reference={o.ref} />
        </>
      )}
      {!hasDebt && (
        <button className="outline" onClick={() => open('receipt')}>
          <Icon name="check" />
          Ver constancia
        </button>
      )}
    </div>
  );
}
function Schedule({ row, admin, plans, open }) {
  const next = row.scheduled;
  const estimate = row.forecast;
  return (
    <section className="bill-block">
      <h3>Próximo período</h3>
      <small>
        {next
          ? (next.plan === 'baja' ? 'Baja programada' : 'Plan ' + planName(plans, next.plan)) +
            ' desde ' +
            month(next.period) +
            '.'
          : 'Se mantiene el plan ' + planName(plans, row.plan) + '.'}
      </small>
      {estimate && (
        <div className="bill-box">
          <strong>Estimación hasta el cierre</strong>
          <dl className="bill-lines">
            <Line label="Cuota del plan">{money(estimate.price)}</Line>
            <Line label="Canjes sin reutilizar">{minus(estimate.discount)}</Line>
            <Line label="Saldo a favor aplicado">{minus(estimate.credit)}</Line>
            <Line label={'A pagar en ' + month(estimate.period)} total>
              {money(estimate.due)}
            </Line>
            {!!estimate.carryOut && <Line label="Saldo para futuras cuotas">{money(estimate.carryOut)}</Line>}
          </dl>
          <small>El importe puede cambiar con las operaciones que se confirmen hasta fin de mes.</small>
        </div>
      )}
      {admin && (
        <button className="outline" onClick={() => open('schedule')}>
          <Icon name="clock" />
          Programar cambio
        </button>
      )}
    </section>
  );
}
function Account({ row, order: o, admin, data, current, open, back }) {
  const { plans, today, period } = data;
  const active = current && row.enabled && o && o.ref === row.orders[0]?.ref && o.status !== 'Anulada';
  const plan = planName(plans, o?.plan ?? row.plan);
  const atRisk = o?.follow && o.follow.date <= today;
  return (
    <>
      {admin && (
        <button className="bill-link bill-back" onClick={back}>
          <Icon name="arrowLeft" />
          Todos los comercios
        </button>
      )}
      <div className="bill-layout">
        <div className="bill-part">
          <div className="bill-head">
            <div className="bill-kicker">
              Puesto {no(row.i)} · Plan {plan}
            </div>
            <h3>{row.name}</h3>
            {o && (
              <small>
                Cuota de {month(o.period)}
                {o.period !== period ? (active ? ' · Renovación pausada' : ' · Historial') : ''}
              </small>
            )}
          </div>
          {(!o || o.status === 'Anulada') && (
            <div className="bill-balance">
              <h3>
                {o ? 'Cuota anulada' : !row.orders.length ? 'Modo de prueba' : 'Sin cuota en este período'}
              </h3>
              {!row.orders.length ? (
                <p>
                  El puesto todavía no tiene cobranzas activas. No se genera deuda por las pruebas anteriores.
                </p>
              ) : (
                <p>Consultá los meses anteriores para ver los pagos y las constancias.</p>
              )}
            </div>
          )}
          {current && !!row.retained && (
            <div className="bill-box">
              Se conservan {money(row.retained)} a favor para cuando se reactive la membresía.
            </div>
          )}
          {o && o.status !== 'Anulada' && (
            <>
              <Balance
                row={row}
                o={o}
                admin={admin}
                active={active}
                open={open}
                previous={o.period !== period}
              />
              <section className="bill-block">
                <h3>Cómo se calcula</h3>
                <Breakdown o={o} />
              </section>
            </>
          )}
          {current && !row.enabled && (admin || row.start) && (
            <section className="bill-block">
              <h3>{row.start ? 'Inicio programado' : 'Empezar la cobranza'}</h3>
              <p>
                Plan {planName(plans, row.plan)} · {money(row.cap + row.fee)} por mes
              </p>
              {row.start ? (
                <>
                  <p>
                    La cobranza empieza el <strong>{date(row.start)}</strong>. Hasta entonces se mantiene el
                    estado actual del puesto.
                  </p>
                  {admin && (
                    <button className="outline" onClick={() => open('cancelStart')}>
                      Cancelar inicio
                    </button>
                  )}
                </>
              ) : (
                <>
                  <small>Si activás hoy, la primera cuota corresponde al mes en curso, sin prorrateo.</small>
                  <button className="cta" onClick={() => open('activate')}>
                    Activar cobranza
                  </button>
                  <button className="outline" onClick={() => open('planStart')}>
                    Empezar el próximo mes
                  </button>
                </>
              )}
            </section>
          )}
          {active && o.period === period && (admin || row.scheduled || row.forecast) && (
            <Schedule row={row} admin={admin} plans={plans} open={open} />
          )}
        </div>
        {o && (
          <div className="bill-part">
            {admin && active && o.remaining > 0 && (
              <div className={'bill-contact ' + (review(o) ? 'review' : '')}>
                <strong>{o.follow?.result ?? 'Seguimiento de cobro'}</strong>
                <small>
                  {o.follow
                    ? (atRisk ? 'Revisar hoy' : 'Revisar el ' + date(o.follow.date)) + ' · Solo Seven Cats'
                    : review(o)
                      ? 'Recordatorios en pausa hasta resolver la revisión.'
                      : 'Anotá el último contacto y cuándo volver a revisar.'}
                </small>
                <button className="bill-link" onClick={() => open('follow')}>
                  <Icon name="edit" />
                  Registrar gestión
                </button>
              </div>
            )}
            {admin && <Payments o={o} active={active} open={open} />}
            <History o={o} admin={admin} />
          </div>
        )}
      </div>
    </>
  );
}

const actions = {
  activate: ['Activar cobranza', 'Confirmar activación', 'Se emitió la primera cuota.'],
  planStart: ['Empezar el próximo mes', 'Confirmar inicio', 'Inicio programado para el próximo mes.'],
  cancelStart: ['Cancelar inicio', 'Confirmar cancelación', 'Se canceló el inicio programado.'],
  schedule: ['Programar cambio', 'Guardar programación', 'Programación guardada.'],
  payment: ['Registrar transferencia', 'Guardar transferencia', 'Movimiento guardado.'],
  verify: ['Confirmar acreditación', 'Aplicar pago', 'Acreditación confirmada.'],
  reject: ['Rechazar transferencia', 'Confirmar rechazo', 'Transferencia rechazada.'],
  reverse: ['Revertir transferencia', 'Confirmar reversión', 'Reversión registrada.'],
  report: ['Informar pago', 'Enviar aviso', 'Aviso registrado. Aguardá la verificación de Seven Cats.'],
  claim: ['Reclamar una diferencia', 'Enviar reclamo', 'Reclamo enviado a Seven Cats.'],
  resolve: ['Responder reclamo', 'Enviar respuesta', 'Respuesta registrada. El saldo se mantiene.'],
  dismiss: ['Cerrar aviso', 'Cerrar sin acreditar', 'Aviso cerrado sin acreditar un pago.'],
  follow: ['Registrar gestión', 'Guardar gestión', 'Seguimiento guardado.'],
  reminder: [
    'Preparar recordatorio',
    'Registrar preparación',
    'Preparación registrada. No se envió ningún mensaje.',
  ],
  receipt: ['Constancia de renovación', 'Descargar constancia', ''],
};
const reasons = {
  verify:
    'Verificá que la operación está acreditada, que el titular y el destino coinciden y que el movimiento no fue aplicado antes.',
  reject: 'El movimiento observado se descartará sin modificar lo cobrado.',
  reverse:
    'Hacelo solo si el extracto confirma la reversión. Se recalcularán el pendiente y la cobertura sin borrar el movimiento original.',
  dismiss: 'Se cerrará el aviso sin acreditar una transferencia. Se conserva la deuda.',
};

function Receipt({ row, o, plans }) {
  const lines = [
    'tuCliente · Constancia de renovación',
    row.name + ' · Puesto ' + no(row.i),
    'Plan ' + planName(plans, o.plan) + ' · ' + month(o.period),
    o.ref,
    'Cuota ' + money(o.price),
    'Canjes sin reutilizar ' + money(o.discount),
    'Saldo a favor anterior ' + money(o.carryIn),
    'Pagos aplicados ' + money(applied(o)),
    'Pendiente ' + money(o.remaining),
    'Saldo para próximas cuotas ' + money(o.credit),
    'Ensayo sin valor fiscal ni bancario.',
  ];
  return (
    <>
      <div className="bill-receipt">
        {lines.map((line, i) => (
          <p key={i}>{line}</p>
        ))}
      </div>
      <button className="cta" onClick={() => save('TuCliente-' + o.ref + '.txt', lines.join('\r\n'))}>
        Descargar constancia
      </button>
    </>
  );
}

function TransferFields({ o, today }) {
  const [input, setInput] = useState(amount(o.remaining));
  const [id, setId] = useState('');
  const [day, setDay] = useState(today);
  const [verified, verify] = useState(false);
  const [observe, reviewing] = useState(false);
  const [reading, setReading] = useState(false);
  const [csv, setCsv] = useState(null);
  const value = cents(input),
    diff = o.remaining - value;
  function edit(change, value) {
    change(value);
    verify(false);
    setCsv(null);
  }
  async function importFile(e) {
    const file = e.target.files[0];
    if (!file) return;
    e.target.value = '';
    setReading(true);
    edit(setId, '');
    setInput(amount(o.remaining));
    setDay(today);
    reviewing(false);
    try {
      if (file.size > 2 * 1024 * 1024) throw Error('Elegí un archivo de hasta 2 MB.');
      const transfer = buscarTransferencia(await file.text(), o, today);
      setInput(amount(transfer.amount));
      setId(transfer.id);
      setDay(transfer.date);
      setCsv({
        text: 'Se encontró una coincidencia en ' + file.name + '. Revisá los datos antes de guardar.',
      });
    } catch (error) {
      setCsv({ error: true, text: error.message });
    } finally {
      setReading(false);
    }
  }
  return (
    <>
      <details className="bill-csv">
        <summary>Completar desde un CSV de ensayo</summary>
        <small>Se busca una sola fila para {o.ref}. El archivo se lee en este dispositivo.</small>
        <code>referencia;operacion;importe;fecha</code>
        <small>Importes en pesos sin separador de miles. Fecha AAAA-MM-DD.</small>
        <label className="bill-picker">
          Elegir archivo CSV
          <input
            type="file"
            accept=".csv,text/csv"
            aria-label="Extracto de ensayo"
            disabled={reading}
            onChange={importFile}
          />
        </label>
        {reading && <small role="status">Leyendo el extracto…</small>}
        {csv && (
          <small className={csv.error ? 'bill-risk' : ''} role={csv.error ? 'alert' : 'status'}>
            {csv.text}
          </small>
        )}
      </details>
      <label>
        Referencia bancaria
        <input
          name="id"
          required
          value={id}
          readOnly={reading}
          onChange={(e) => edit(setId, e.target.value)}
          autoComplete="off"
          minLength={3}
          maxLength={80}
          pattern="[A-Za-z0-9._\/\-]{3,80}"
          placeholder="Ej. TR-001"
        />
      </label>
      <small>Usá una referencia única del extracto de ensayo. No cargues comprobantes ni datos reales.</small>
      <div className="bill-half">
        <label>
          Importe en pesos
          <input
            name="amount"
            required
            inputMode="decimal"
            value={input}
            readOnly={reading}
            onChange={(e) => edit(setInput, e.target.value)}
          />
        </label>
        <label>
          Fecha de acreditación
          <input
            name="date"
            required
            type="date"
            min={o.issuedDate ?? o.period + '-01'}
            max={today}
            value={day}
            readOnly={reading}
            onChange={(e) => edit(setDay, e.target.value)}
          />
        </label>
      </div>
      <label className="bill-check">
        <input
          type="checkbox"
          name="observed"
          checked={observe}
          disabled={reading}
          onChange={(e) => {
            reviewing(e.target.checked);
            verify(false);
          }}
        />
        Dejar en revisión sin aplicar el importe
      </label>
      {!observe && (
        <label className="bill-check">
          <input
            type="checkbox"
            required
            name="verified"
            checked={verified}
            disabled={reading}
            onChange={(e) => verify(e.target.checked)}
          />
          Verifiqué en el extracto de ensayo la acreditación, el importe, el titular y el destino.
        </label>
      )}
      <div className="bill-box" aria-live="polite">
        {!value
          ? 'Ingresá pesos sin separador de miles y hasta dos decimales.'
          : observe
            ? 'La cuenta seguirá con ' + money(o.remaining) + ' pendientes.'
            : diff > 0
              ? 'Quedarán ' + money(diff) + ' por cobrar.'
              : diff < 0
                ? 'Quedarán ' + money(-diff) + ' a favor para las próximas cuotas.'
                : 'La cuota quedará cubierta.'}
      </div>
    </>
  );
}

function ScheduleFields({ row, plans }) {
  const [id, setId] = useState(row.scheduled?.plan ?? '');
  const next = plans.find((p) => p.id === id);
  return (
    <>
      <label>
        Próximo plan
        <select name="plan" value={id} onChange={(e) => setId(e.target.value)} required={!row.scheduled}>
          <option value="">{row.scheduled ? 'Cancelar cambio programado' : 'Elegí una opción'}</option>
          {plans
            .filter((p) => p.id !== row.plan)
            .map((p) => (
              <option key={p.id} value={p.id}>
                {p.name} · {money(p.fee + p.cap)}
              </option>
            ))}
          <option value="baja">Dar de baja al cierre</option>
        </select>
      </label>
      <small>El cambio rige a partir del próximo mes. La cuota actual se mantiene.</small>
      {id === 'baja' && (
        <div className="bill-box">
          Se suspenderá la participación al finalizar el mes. Los clientes conservarán sus sellos.
        </div>
      )}
      {next && (
        <div className="bill-box">
          El nuevo plan incluye {money(next.cap)} de cupo por {money(next.fee + next.cap)} al mes antes de
          descuentos.
        </div>
      )}
    </>
  );
}
function FormFields({ kind, row, order: o, payment: p, data }) {
  const { plans, period, today } = data;
  const start = kind === 'planStart' ? nextStart(period) : null;
  switch (kind) {
    case 'cancelStart':
      return (
        <p>
          Se cancelará el inicio del {date(row.start)}. El puesto seguirá en su estado actual y no se emitirá
          esa cuota.
        </p>
      );
    case 'planStart':
    case 'activate':
      return (
        <>
          {start && (
            <p>
              La cobranza empezará el <strong>{date(start)}</strong>. Hasta entonces se mantiene el estado
              actual del puesto, sin generar una cuota este mes.
            </p>
          )}
          <div className="bill-box">
            <strong>
              Plan {planName(plans, row.plan)} · {month(start ? start.slice(0, 7) : period)}
            </strong>
            <p>
              Se emitirá la cuota completa de {money(row.cap + row.fee)}, con {money(row.cap)} de cupo
              incluido. {!start && 'La renovación es el primer día del mes próximo.'}
            </p>
            {!!row.retained && (
              <p>
                Con el saldo a favor de {money(row.retained)}, quedan{' '}
                {money(Math.max(0, row.cap + row.fee - row.retained))} por pagar.
              </p>
            )}
          </div>
          <p>
            Al iniciar la cobranza, el puesto quedará en pausa hasta cubrir la primera cuota. El responsable
            podrá ingresar a Mi membresía para informar el pago.
          </p>
          <small>Es una prueba. No se debitará dinero ni se generarán deudas por meses anteriores.</small>
        </>
      );
    case 'schedule':
      return <ScheduleFields row={row} plans={plans} />;
    case 'payment':
      return <TransferFields o={o} today={today} />;
    case 'claim':
    case 'resolve':
      return (
        <>
          {kind === 'resolve' && (
            <p className="bill-box">{o.events.find((e) => e.kind === 'claim')?.detail}</p>
          )}
          <p>
            {kind === 'claim'
              ? 'Contale a Seven Cats qué importe querés revisar. El saldo y el vencimiento se mantienen.'
              : 'El comercio verá tu respuesta. Se cerrará el reclamo sin modificar el saldo.'}
          </p>
          <label>
            {kind === 'claim' ? 'Mensaje para Seven Cats' : 'Respuesta para el comercio'}
            <input name="note" required maxLength={240} autoComplete="off" />
          </label>
          <small>Hasta 240 caracteres. Evitá datos personales o bancarios.</small>
        </>
      );
    case 'report':
      return (
        <>
          <p>
            La cuota tiene {money(o.remaining)} pendientes. El saldo cambiará cuando Seven Cats confirme la
            acreditación.
          </p>
          <label>
            Referencia del pago
            <input name="note" required maxLength={240} placeholder="Ej. TR-001" autoComplete="off" />
          </label>
          <small>Usá solo datos de prueba. No compartas claves ni números de cuenta.</small>
        </>
      );
    case 'follow':
      return (
        <>
          <label>
            Resultado del contacto
            <select name="result">
              {['Compromiso de pago', 'Sin respuesta', 'Pidió aclaración', 'Derivado a soporte'].map(
                (text) => (
                  <option key={text}>{text}</option>
                ),
              )}
            </select>
          </label>
          <label>
            Próxima revisión
            <input type="date" name="date" required min={today} defaultValue={today} />
          </label>
          <label>
            Nota interna (opcional)
            <input name="note" maxLength={240} />
          </label>
          <small>Solo visible para Seven Cats. La gestión no cambia el saldo.</small>
        </>
      );
    case 'reminder':
      return (
        <>
          <div className="bill-box">
            Hola, {row.name}. Para renovar el plan {planName(plans, o.plan)} de {month(o.period)} quedan{' '}
            {money(o.remaining)}. {o.overdue ? 'El plazo venció el ' : 'Podés pagar hasta el '}
            {date(o.dueDate)}. Consultá Administración → Mi membresía. Si ya transferiste, informá el pago
            desde ahí.
          </div>
          <small>Solo se registra la preparación del recordatorio. No se envía ningún mensaje.</small>
        </>
      );
    default:
      return (
        <>
          {p && (
            <div className="bill-box">
              {p.id} · {money(p.amount)} · {date(p.date)}
            </div>
          )}
          <p>{reasons[kind]}</p>
          <label>
            Motivo
            <input name="note" maxLength={240} required />
          </label>
        </>
      );
  }
}
function read(kind, d, payment) {
  const field = (name) => String(d.get(name) ?? '').trim();
  const note = field('note');
  if (d.has('note') && kind !== 'follow' && !note) throw Error('Completá el campo antes de guardar.');
  if (kind === 'payment') {
    const id = field('id');
    if (!operacionValida(id))
      throw Error('Usá de 3 a 80 letras sin acentos, números o símbolos de referencia, sin espacios.');
    const value = cents(field('amount'));
    if (value <= 0)
      throw Error('Ingresá un importe positivo, sin separador de miles y con hasta dos decimales.');
    if (!d.has('observed') && !d.has('verified')) throw Error('Confirmá la verificación del extracto.');
    return { id, amount: value, date: field('date'), observed: d.has('observed') };
  }
  if (kind === 'follow') return { result: field('result'), date: field('date'), note };
  if (kind === 'schedule') return { plan: field('plan') };
  if (payment) return { id: payment.id, note };
  return d.has('note') ? { note } : {};
}

function ActionDialog({ action, data, submit, busy, close, blocked }) {
  const { kind, row, order } = action;
  const [title, confirm] = actions[kind];
  const [error, showError] = useState('');
  const ref = useRef(null),
    attempt = useRef(null);
  useEffect(() => {
    const dialog = ref.current;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  async function saveForm(e) {
    e.preventDefault();
    if (busy || blocked) return;
    showError('');
    try {
      const fields = read(kind, new FormData(e.currentTarget), action.payment);
      const payload = { kind, i: row.i, ref: row.orders[0]?.ref ?? '', version: row.version, ...fields };
      if (['activate', 'planStart', 'cancelStart'].includes(kind)) payload.period = action.period;
      const key = JSON.stringify(payload);
      if (attempt.current?.key !== key) attempt.current = { key, id: requestId() };
      await submit({ ...payload, requestId: attempt.current.id });
    } catch (e) {
      showError(e.message);
    }
  }
  return (
    <dialog
      className="bill-dialog"
      ref={ref}
      aria-labelledby="bill-title"
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) close();
      }}
    >
      <div className="inner">
        <button type="button" className="close" aria-label="Cerrar" disabled={busy} onClick={close}>
          <Icon name="x" />
        </button>
        <div>
          <h2 id="bill-title">{title}</h2>
          <small>
            {row.name}
            {order ? ' · ' + order.ref : ''}
          </small>
        </div>
        {kind === 'receipt' ? (
          blocked ? (
            <div role="alert" className="warn">
              {blocked}
            </div>
          ) : (
            <Receipt row={row} o={order} plans={data.plans} />
          )
        ) : (
          <form onSubmit={saveForm}>
            <FormFields {...action} data={data} />
            {(error || blocked) && (
              <div className="warn" role="alert">
                {blocked || error}
              </div>
            )}
            <button className="cta" disabled={busy || !!blocked}>
              {busy ? 'Guardando…' : confirm}
            </button>
            <button className="bill-link" type="button" disabled={busy} onClick={close}>
              Cancelar
            </button>
          </form>
        )}
      </div>
    </dialog>
  );
}
function useBilling(api) {
  const [data, setData] = useState(null),
    [offline, setOffline] = useState(''),
    [busy, setBusy] = useState(false);
  const serial = useRef(0),
    saving = useRef(false),
    reading = useRef(false);
  const fail = useCallback((error) => {
    if ([401, 403].includes(error.status)) setData(null);
    setOffline(
      error.status ? error.message : 'No se pudo actualizar la cuenta. Verificá la conexión y reintentá.',
    );
  }, []);
  const refresh = useCallback(async () => {
    if (saving.current || reading.current) return;
    const tag = ++serial.current;
    reading.current = true;
    try {
      const result = await api(path);
      if (tag === serial.current) {
        setData(result);
        setOffline('');
      }
    } catch (e) {
      if (tag === serial.current) fail(e);
    } finally {
      if (tag === serial.current) reading.current = false;
    }
  }, [api, fail]);
  useEffect(() => {
    refresh();
    const poll = () => {
      if (!document.hidden) refresh();
    };
    const id = setInterval(poll, 15000);
    document.addEventListener('visibilitychange', poll);
    window.addEventListener('focus', poll);
    window.addEventListener('online', poll);
    return () => {
      serial.current++;
      reading.current = false;
      clearInterval(id);
      document.removeEventListener('visibilitychange', poll);
      window.removeEventListener('focus', poll);
      window.removeEventListener('online', poll);
    };
  }, [refresh]);
  async function write(payload) {
    if (saving.current || offline) return false;
    const tag = ++serial.current;
    saving.current = true;
    reading.current = false;
    setBusy(true);
    try {
      const result = await api(path, payload);
      if (tag !== serial.current) return false;
      setData(result);
      return result;
    } catch (e) {
      if (!e.status || e.status >= 500 || [401, 403, 409].includes(e.status)) {
        saving.current = false;
        if (!e.status || e.status >= 500) fail(e);
        await refresh();
        if (!e.status || e.status >= 500)
          throw Error('No pudimos confirmar el resultado. Revisá los movimientos antes de reintentar.');
      }
      throw e;
    } finally {
      saving.current = false;
      setBusy(false);
    }
  }
  return { data, busy, offline, refresh, write };
}

export function Cobros({ s, api }) {
  const admin = s.role === 'Superadmin';
  const { data, busy, offline, refresh, write } = useBilling(api);
  const [monthId, chooseMonth] = useState(''),
    [filter, setFilter] = useState('Todas'),
    [query, setQuery] = useState('');
  const [selected, select] = useState(null),
    [action, show] = useState(null),
    [notice, announce] = useState(null);
  const detail = useRef(null),
    listRef = useRef(null);
  const retry = offline && (
    <div className="warn bill-flex" role="alert">
      {offline}
      <button disabled={busy} className="outline" onClick={refresh}>
        Reintentar
      </button>
    </div>
  );
  if (!data) return <div className="billing">{retry || <p role="status">Cargando membresías…</p>}</div>;
  const { rows, plans, today } = data;
  const months = [...new Set([data.period, ...rows.flatMap((r) => r.orders.map((o) => o.period))])]
    .sort()
    .reverse();
  const period = monthId || data.period;
  const current = period === data.period;
  const accounts = rows.map((row) => ({
    row,
    order: row.orders.find((o) => o.period === period) ?? (current && row.enabled ? row.orders[0] : null),
    retained: current ? (row.retained ?? 0) : 0,
  }));
  const needle = normalize(query);
  const list = accounts.filter(
    ({ row, order, retained }) =>
      filters[filter](order, today, retained) &&
      normalize(row.name + ' ' + no(row.i) + ' ' + (order?.ref ?? '')).includes(needle),
  );
  if (filter === 'Revisar hoy') {
    list.sort(
      ({ order: a }, { order: b }) => nextAction(a).localeCompare(nextAction(b)) || b.remaining - a.remaining,
    );
  }
  const chosen = list.find((a) => a.row.i === selected) ?? list[0];
  const visibleDetail = selected !== null && selected === chosen?.row.i;
  const blocked =
    offline ||
    (action &&
    (action.row.version !== rows.find((r) => r.i === action.row.i)?.version || data.period !== action.period)
      ? 'La cuenta cambió. Cerrá esta ventana y revisá los datos actuales.'
      : '');
  function focus(ref) {
    requestAnimationFrame(() => {
      ref.current?.focus({ preventScroll: true });
      ref.current?.scrollIntoView({ block: 'nearest' });
    });
  }
  function open(kind, payment) {
    announce(null);
    show({ kind, payment, ...chosen, period: data.period });
  }
  async function submit(payload) {
    const result = await write(payload);
    if (!result) return;
    const account = result.rows.find((r) => r.i === payload.i);
    show(null);
    announce(account && { i: account.i, version: account.version, text: actions[action.kind][2] });
    setFilter('Todas');
    select(action.row.i);
    focus(detail);
  }
  function reset() {
    announce(null);
    select(null);
  }
  return (
    <section className="billing" aria-label={admin ? 'Cobros de membresías' : 'Mi membresía'}>
      <div className="bill-flex bill-heading">
        <div>
          <h2>{admin ? 'Cobros de membresías' : 'Mi membresía'}</h2>
          <small>Ensayo sin dinero real · {admin ? 'Seven Cats' : rows[0]?.name}</small>
        </div>
        <div className="bill-actions">
          <select
            aria-label="Mes de cobranza"
            value={period}
            onChange={(e) => {
              reset();
              chooseMonth(e.target.value === data.period ? '' : e.target.value);
              setFilter('Todas');
              setQuery('');
            }}
          >
            {months.map((m) => (
              <option key={m} value={m}>
                {month(m).charAt(0).toUpperCase() + month(m).slice(1)}
              </option>
            ))}
          </select>
          {admin && (
            <button className="soft" disabled={!!offline} onClick={() => exportCsv(accounts, plans, period)}>
              <Icon name="receipt" />
              Exportar CSV
            </button>
          )}
          <button className="bill-link" onClick={refresh} disabled={busy} aria-label="Actualizar cobros">
            <Icon name="refresh" />
          </button>
        </div>
      </div>
      {retry}
      {notice && notice.i === chosen?.row.i && notice.version === chosen.row.version && (
        <div className="notice" role="status">
          {notice.text}
        </div>
      )}
      {admin && <Metrics accounts={accounts} period={period} />}
      <div
        className={
          'bill-content ' + (admin ? 'bill-admin' : 'bill-owner') + (visibleDetail ? ' bill-open' : '')
        }
      >
        {admin && (
          <div ref={listRef} tabIndex={-1} className="bill-inbox">
            <Accounts
              list={list}
              chosen={chosen?.row.i}
              filter={filter}
              setFilter={(f) => {
                reset();
                setFilter(f);
              }}
              query={query}
              setQuery={(q) => {
                reset();
                setQuery(q);
              }}
              select={(i) => {
                announce(null);
                select(i);
                focus(detail);
              }}
              plans={plans}
              today={today}
            />
          </div>
        )}
        {chosen && (
          <div ref={detail} tabIndex={-1} className="bill-detail" key={chosen.row.i + '-' + period}>
            <Account
              {...chosen}
              admin={admin}
              data={data}
              current={current}
              open={open}
              back={() => {
                reset();
                focus(listRef);
              }}
            />
          </div>
        )}
      </div>
      {action && <ActionDialog {...{ action, data, submit, busy, blocked }} close={() => show(null)} />}
    </section>
  );
}
