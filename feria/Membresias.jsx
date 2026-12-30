import React, { useState } from 'react';
import { no, peso as $, S } from './modelo.mjs';

const month = new Intl.DateTimeFormat('es-AR', { month: 'long', year: 'numeric', timeZone: 'UTC' });
function monthName(period) {
  const name = month.format(new Date(period + '-01T00:00:00Z'));
  return name[0].toUpperCase() + name.slice(1);
}
const planName = (plans, id) => plans.find((p) => p.id === id)?.name ?? id;
const available = (row) => row.quota ?? row.remaining;
const reserved = (row) => row.remaining - available(row);

function download({ period, rows }, plans) {
  const money = (n) => (n / 100).toFixed(2).replace('.', ',');
  // Un nombre de puesto puede contener separadores, comillas o fórmulas de planilla.
  const cell = (s) => '"' + (/^\s*[=+\-@]/.test(s) ? "'" : '') + s.replaceAll('"', '""') + '"';
  const lines = [
    [
      'Mes',
      'Puesto',
      'Nombre',
      'Plan',
      'Compras',
      'Clientes',
      'Clientes con más de una compra',
      'Ventas en dinero ARS',
      'Cupo ARS',
      'Emitido ARS',
      'Reservado ARS',
      'Disponible ARS',
      'Canjes recibidos ARS',
      'Tarifa Seven Cats ARS',
      'Primer abono ARS',
      'Neto renovación ARS',
      'A pagar ARS',
      'A favor ARS',
    ],
    ...rows.map((r) => [
      period,
      no(r.i),
      cell(r.name),
      cell(planName(plans, r.plan)),
      r.visits,
      r.customers,
      r.returning,
      ...[
        r.paid,
        r.cap,
        r.issued,
        reserved(r),
        available(r),
        r.used,
        r.fee,
        r.first,
        r.due,
        Math.max(0, r.due),
        Math.max(0, -r.due),
      ].map(money),
    ]),
  ];
  const csv = '\uFEFF' + lines.map((line) => line.join(';')).join('\r\n');
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
  link.download = 'TuCliente-membresias-simulacion-' + period + '.csv';
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}

function PlanEditor({ row, plans, period, send }) {
  const [id, select] = useState(row.plan);
  const plan = plans.find((p) => p.id === id);
  const occupied = row.issued + reserved(row);
  const canSave = plan && plan.id !== row.plan && plan.cap >= occupied;
  return (
    <details className="membership-edit">
      <summary>Cambiar plan de este mes</summary>
      <div className="membership-tools">
        <select aria-label="Nuevo plan" value={id} onChange={(e) => select(e.target.value)}>
          {plans.map((p) => (
            <option key={p.id} value={p.id} disabled={p.cap < occupied}>
              {p.name} · {$(p.cap)} de cupo{p.cap < occupied ? ' · insuficiente' : ''}
            </option>
          ))}
        </select>
        <button
          type="button"
          className="cta"
          disabled={!canSave}
          onClick={() => send({ kind: 'plan', i: row.i, period, plan: id, previous: row.plan })}
        >
          Aplicar plan
        </button>
      </div>
      <small aria-live="polite">
        {canSave
          ? 'Tarifa de ' +
            $(plan.fee) +
            ' y cupo de ' +
            $(plan.cap) +
            '. Primer abono de ' +
            $(plan.fee + plan.cap) +
            '. Se conserva el crédito emitido.'
          : 'El cupo debe cubrir el crédito emitido y las reservas de este puesto (' + $(occupied) + ').'}
      </small>
    </details>
  );
}

function Totals({ rows }) {
  const sum = (value) => $(rows.reduce((total, row) => total + value(row), 0));
  return (
    <dl className="membership-totals">
      <div>
        <dt>Tarifas de Seven Cats</dt>
        <dd>{sum((r) => r.fee)}</dd>
      </div>
      <div>
        <dt>A pagar por los puestos</dt>
        <dd>{sum((r) => Math.max(0, r.due))}</dd>
      </div>
      <div>
        <dt>A favor de los puestos</dt>
        <dd>{sum((r) => Math.max(0, -r.due))}</dd>
      </div>
    </dl>
  );
}

function Statement({ row: r, plans, current }) {
  const plan = plans.find((p) => p.id === r.plan);
  return (
    <div className="membership-sheet">
      <div className="membership-quota">
        <h3>Plan {plan?.name ?? r.plan}</h3>
        <strong>
          {$(available(r))} {current ? 'disponibles' : 'sin emitir'}
        </strong>
        <progress aria-label="Cupo emitido y reservado" value={r.issued + reserved(r)} max={r.cap} />
        <span>
          {$(r.issued)} emitidos de {$(r.cap)}
        </span>
        {reserved(r) > 0 && <span>{$(reserved(r))} pendientes de confirmación</span>}
        <small>
          Cupo de{' '}
          {plan?.cap === r.cap && plan.credits && plan.credits.toLocaleString('es-AR') + ' créditos · '}
          {(r.cap / S).toLocaleString('es-AR')} sellos
        </small>
        {current && r.remaining === 0 && (
          <b>Cupo agotado. Podés aceptar canjes cubiertos por completo con sellos.</b>
        )}
      </div>
      <dl className="membership-receipt">
        <div>
          <dt>Primer abono (cupo + tarifa)</dt>
          <dd>{$(r.first)}</dd>
        </div>
        <div>
          <dt>Tarifa de Seven Cats</dt>
          <dd>{$(r.fee)}</dd>
        </div>
        <div>
          <dt>Crédito emitido</dt>
          <dd>+ {$(r.issued)}</dd>
        </div>
        <div>
          <dt>Sellos recibidos</dt>
          <dd>− {$(r.used)}</dd>
        </div>
        <div>
          <dt>{r.due < 0 ? 'Saldo a favor' : 'Renovación estimada'}</dt>
          <dd>{$(Math.abs(r.due))}</dd>
        </div>
      </dl>
      <small>
        Con el mismo plan, al renovar se repone solo el crédito emitido y se descuentan los sellos recibidos.
      </small>
    </div>
  );
}

export function Membresias({ s, send }) {
  const [past, setPast] = useState('');
  const [shop, setShop] = useState(null);
  const { monthly, role } = s;
  const admin = role === 'Organización';
  if (!monthly || (!admin && role !== 'Responsable')) return null;
  // Los sondeos reemplazan monthly. Guardamos solo la selección y leemos siempre la última foto.
  const { plans, history } = monthly;
  const view = history.find((m) => m.period === past) ?? monthly;
  const current = view === monthly;
  const row = view.rows.find((r) => r.i === (admin ? shop : s.i)) ?? view.rows[0];
  return (
    <section className="card membership">
      <div className="membership-tools">
        <div>
          <h2>{admin ? 'Membresías' : 'Mi membresía'}</h2>
          <small>Simulación mensual sin cobros reales</small>
        </div>
        <select
          aria-label="Mes de la membresía"
          value={current ? '' : view.period}
          onChange={(e) => setPast(e.target.value)}
        >
          <option value="">{monthName(monthly.period)} · en curso</option>
          {history.map((m) => (
            <option key={m.period} value={m.period}>
              {monthName(m.period)} · cerrado
            </option>
          ))}
        </select>
        {admin && (
          <button type="button" className="soft" onClick={() => download(view, plans)}>
            Descargar CSV
          </button>
        )}
      </div>
      {admin && <Totals rows={view.rows} />}
      {row ? (
        <>
          {admin && (
            <label className="membership-shop">
              Detalle por puesto
              <select value={row.i} onChange={(e) => setShop(Number(e.target.value))}>
                {view.rows.map((r) => (
                  <option key={r.i} value={r.i}>
                    {no(r.i)} · {r.name}
                    {available(r) === 0 ? ' · sin cupo' : ''}
                  </option>
                ))}
              </select>
            </label>
          )}
          <Statement row={row} plans={plans} current={current} />
          <div className="membership-activity">
            {row.visits ? (
              <>
                <span>
                  {row.visits} {row.visits === 1 ? 'compra' : 'compras'} · {$(row.paid)} en dinero
                </span>
                <span>
                  Clientes que repitieron ·{' '}
                  <b>
                    {row.returning} de {row.customers}
                  </b>
                </span>
              </>
            ) : (
              'Sin compras en este puesto durante el mes.'
            )}
          </div>
          {admin && current && (
            <PlanEditor
              key={view.period + '-' + row.i + '-' + row.plan}
              row={row}
              plans={plans}
              period={view.period}
              send={send}
            />
          )}
        </>
      ) : (
        <small>Sin movimientos en este mes.</small>
      )}
    </section>
  );
}
