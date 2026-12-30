import React, { useRef, useState } from 'react';
import { Icon } from '../src/components/Icon';
import { no, peso as $, S } from './modelo.mjs';

const month = new Intl.DateTimeFormat('es-AR', { month: 'long', year: 'numeric', timeZone: 'UTC' });
function monthName(period) {
  const name = month.format(new Date(period + '-01T00:00:00Z'));
  return name[0].toUpperCase() + name.slice(1);
}
const planName = (plans, id) => plans.find((p) => p.id === id)?.name ?? id;
const available = (row) => row.quota ?? row.remaining;
const reserved = (row) => row.reserved ?? row.remaining - available(row);
const credits = (cents) => cents / 500;
const num = (n) => n.toLocaleString('es-AR', { maximumFractionDigits: 5 });
const cr = (cents) => num(credits(cents));
const stamps = (cents) =>
  cents > 0 && cents < S ? 'Menos de 1 sello' : num(cents / S) + (cents === S ? ' sello' : ' sellos');
const total = (rows, field) => rows.reduce((sum, r) => sum + r[field], 0);

function download({ period, rows }, plans) {
  const money = (n) => (n / 100).toFixed(2).replace('.', ',');
  const units = (n) => String(credits(n)).replace('.', ',');
  // Los títulos y nombres pueden contener fórmulas, comillas o separadores de planilla.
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
      'Cupo base en créditos',
      'Cupo rebalanceado en créditos',
      'Créditos otorgados',
      'Créditos consumidos',
      'Créditos reservados',
      'Créditos disponibles',
      'Promociones aprovechadas',
      'Detalle de promociones (usos y créditos)',
      'Ventas en dinero ARS',
      'Cupo ARS',
      'Cupo rebalanceado ARS',
      'Emitido ARS',
      'Reservado ARS',
      'Disponible ARS',
      'Canjes recibidos ARS',
      'Tarifa Seven Cats ARS',
      'Primer abono ARS',
      'Neto renovación ARS',
      'A pagar ARS',
      'A favor ARS',
      'Canjes reutilizados ARS',
      'Descuento por canjes ARS',
      'Cupo vencido ARS',
      'Cuota a renovar ARS',
      'Saldo a favor anterior ARS',
      'Cobranza',
    ],
    ...rows.map((r) => [
      period,
      no(r.i),
      cell(r.name),
      cell(planName(plans, r.plan)),
      r.visits,
      r.customers,
      r.returning,
      ...[r.cap, r.capacity, r.issued, r.used, reserved(r), available(r)].map(units),
      r.promoCount,
      cell(r.promos.map((p) => p.title + ' (' + p.count + ' · ' + units(p.used) + ' cr.)').join(' / ')),
      ...[
        r.paid,
        r.cap,
        r.capacity,
        r.issued,
        reserved(r),
        available(r),
        r.used,
        r.fee,
        r.first,
        r.due,
        Math.max(0, r.due),
        r.carryOut,
        r.reused,
        r.discount,
      ].map(money),
      r.expired == null ? '' : money(r.expired),
      money(r.renewalPrice),
      money(r.carryIn),
      r.managed ? (r.sinRenovacion ? 'Sin renovación' : 'Con renovación') : 'Simulación',
    ]),
  ];
  const csv = '\uFEFF' + lines.map((line) => line.join(';')).join('\r\n');
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
  link.download = 'TuCliente-red-' + period + '.csv';
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}

function PlanEditor({ row, plans, period, send }) {
  const [id, select] = useState(row.plan);
  const plan = plans.find((p) => p.id === id);
  // Los créditos consumidos también respaldan la emisión al reducir un plan.
  const minimum = Math.max(0, row.issued + reserved(row) - row.used);
  const canSave = plan && plan.id !== row.plan && plan.cap >= minimum;
  return (
    <details className="membership-edit">
      <summary>Cambiar plan de este mes</summary>
      <div className="membership-tools">
        <select aria-label="Nuevo plan" value={id} onChange={(e) => select(e.target.value)}>
          {plans.map((p) => (
            <option key={p.id} value={p.id} disabled={p.cap < minimum}>
              {p.name} · {cr(p.cap)} créditos{p.cap < minimum ? ' · insuficiente' : ''}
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
          ? 'Cuota mensual de ' +
            $(plan.fee + plan.cap) +
            '. Con los canjes y las reservas de ' +
            row.name +
            ', quedarían ' +
            cr(plan.cap + row.used - row.issued - reserved(row)) +
            ' créditos disponibles.'
          : 'El cupo del plan debe cubrir al menos ' +
            cr(minimum) +
            ' créditos después de los canjes y las reservas.'}
      </small>
    </details>
  );
}

function Indicators({ rows }) {
  const issued = total(rows, 'issued');
  const used = total(rows, 'used');
  const count = total(rows, 'promoCount');
  const distinct = rows.reduce((sum, r) => sum + r.promos.length, 0);
  return (
    <dl className="membership-metrics">
      {[
        ['Créditos otorgados', 'wallet', cr(issued), stamps(issued)],
        ['Créditos consumidos', 'swap', cr(used), stamps(used)],
        [
          'Promociones aprovechadas',
          'gift',
          num(count),
          distinct === 0
            ? 'Sin canjes de promociones'
            : num(distinct) + (distinct === 1 ? ' promoción distinta' : ' promociones distintas'),
        ],
      ].map(([label, icon, value, hint]) => (
        <div key={label}>
          <dt>
            <Icon name={icon} />
            {label}
          </dt>
          <dd>{value}</dd>
          <small>{hint}</small>
        </div>
      ))}
    </dl>
  );
}

function Quota({ row: r, current }) {
  const free = available(r);
  const held = reserved(r);
  return (
    <div className="membership-quota">
      <h3>{current ? 'Cupo disponible' : 'Cupo al cierre'}</h3>
      <strong>
        {cr(free)} <span>de {cr(r.capacity)} créditos</span>
      </strong>
      <progress aria-label="Créditos disponibles" value={free} max={r.capacity || 1} />
      <dl className="membership-lines">
        <div>
          <dt>Cupo del plan</dt>
          <dd>{cr(r.cap)}</dd>
        </div>
        <div>
          <dt>Por canjes recibidos</dt>
          <dd>+ {cr(r.used)}</dd>
        </div>
        <div>
          <dt>Créditos otorgados</dt>
          <dd>− {cr(r.issued)}</dd>
        </div>
        {held > 0 && (
          <div>
            <dt>En confirmación</dt>
            <dd>− {cr(held)}</dd>
          </div>
        )}
      </dl>
      <small>
        {current && free === 0 ? 'Sin cupo libre. ' : ''}
        Primero se usa el cupo del plan, que vence a fin de mes. Los canjes que no reutilices se descuentan de
        la próxima cuota.
      </small>
    </div>
  );
}

function Promotions({ promos }) {
  const ranking = [...promos].sort((a, b) => b.count - a.count || a.title.localeCompare(b.title, 'es'));
  return (
    <div className="membership-ranking">
      <h3>Canjes por promoción</h3>
      {ranking.length ? (
        <ol>
          {ranking.map((promo, index) => (
            <li key={JSON.stringify([promo.id, promo.title])}>
              <span>{index + 1}</span>
              <div>
                <b>{promo.title}</b>
                <small>{cr(promo.used)} créditos</small>
              </div>
              <strong>
                {num(promo.count)} {promo.count === 1 ? 'canje' : 'canjes'}
              </strong>
            </li>
          ))}
        </ol>
      ) : (
        <p>Todavía no se canjearon promociones en este mes.</p>
      )}
      <small>Los créditos consumidos incluyen las promociones y los descuentos directos con sellos.</small>
    </div>
  );
}

function Activity({ row: r }) {
  return (
    <dl className="membership-activity">
      <div>
        <dt>Compras</dt>
        <dd>{num(r.visits)}</dd>
      </div>
      <div>
        <dt>Clientes</dt>
        <dd>{num(r.customers)}</dd>
      </div>
      <div>
        <dt>Clientes que repitieron</dt>
        <dd>
          {num(r.returning)}
          {r.customers > 0 && <span> · {Math.round((100 * r.returning) / r.customers)}%</span>}
        </dd>
      </div>
    </dl>
  );
}

function Compare({ rows, plans, selected, choose }) {
  const labels = ['Otorgados', 'Consumidos', 'Disponibles', 'Promociones', 'Compras', 'Clientes'];
  return (
    <div className="membership-compare">
      <h3>Actividad por puesto</h3>
      <small>Compará los créditos y los canjes. Elegí un puesto para ver el detalle.</small>
      <div className="membership-columns" aria-hidden="true">
        <span>Puesto y plan</span>
        {labels.map((label) => (
          <span key={label}>{label}</span>
        ))}
      </div>
      {rows.map((r) => (
        <button type="button" key={r.i} aria-pressed={selected === r.i} onClick={() => choose(r.i)}>
          <span>
            {no(r.i)} · {r.name}
            <small>{planName(plans, r.plan)}</small>
          </span>
          {[
            cr(r.issued),
            cr(r.used),
            cr(available(r)),
            num(r.promoCount),
            num(r.visits),
            num(r.customers),
          ].map((value, i) => (
            <span key={labels[i]}>
              <small>{labels[i]}</small>
              {value}
            </span>
          ))}
        </button>
      ))}
    </div>
  );
}

function Settlement({ rows: all, row: r }) {
  const gestionados = all.filter((item) => item.managed);
  const rows = gestionados.length ? gestionados : all;
  const sum = (value) => $(rows.reduce((total, item) => total + value(item), 0));
  return (
    <details className="membership-money">
      <summary>Liquidación mensual</summary>
      <small>
        {gestionados.length
          ? 'Proyección para los puestos con cobranza activada. Consultá las cuotas emitidas en Cobros.'
          : 'Simulación de la red. Todavía no se activaron las cobranzas en este período.'}
      </small>
      <small>
        La próxima cuota se reduce por los canjes sin reutilizar y el saldo a favor anterior. El excedente
        queda para futuras cuotas del mismo puesto.
      </small>
      <div className="membership-sheet">
        <dl className="membership-lines">
          <div>
            <dt>Ventas de la red en dinero</dt>
            <dd>{$(total(rows, 'paid'))}</dd>
          </div>
          <div>
            <dt>Tarifas de Seven Cats</dt>
            <dd>{$(total(rows, 'fee'))}</dd>
          </div>
          <div>
            <dt>Cuotas antes de descuentos</dt>
            <dd>{$(total(rows, 'renewalPrice'))}</dd>
          </div>
          <div>
            <dt>Saldos a favor anteriores</dt>
            <dd>{$(total(rows, 'carryIn'))}</dd>
          </div>
          <div>
            <dt>Descuento por canjes</dt>
            <dd>− {$(total(rows, 'discount'))}</dd>
          </div>
          <div>
            <dt>A pagar por los puestos</dt>
            <dd>{sum((item) => Math.max(0, item.due))}</dd>
          </div>
          <div>
            <dt>A favor de los puestos</dt>
            <dd>{$(total(rows, 'carryOut'))}</dd>
          </div>
        </dl>
        <dl className="membership-lines">
          <div>
            <dt>
              {r.name} · Ventas{!r.managed && ' · Simulación'}
            </dt>
            <dd>{$(r.paid)}</dd>
          </div>
          <div>
            <dt>Canjes recibidos</dt>
            <dd>{$(r.used)}</dd>
          </div>
          <div>
            <dt>Canjes reutilizados</dt>
            <dd>{$(r.reused)}</dd>
          </div>
          <div>
            <dt>{r.expired == null ? 'Cupo del plan sin usar' : 'Cupo vencido'}</dt>
            <dd>{$(r.expired ?? Math.max(0, r.cap - r.issued))}</dd>
          </div>
          <div>
            <dt>Cuota a renovar</dt>
            <dd>{$(r.renewalPrice)}</dd>
          </div>
          <div>
            <dt>Descuento por canjes</dt>
            <dd>− {$(r.discount)}</dd>
          </div>
          <div>
            <dt>Saldo a favor anterior</dt>
            <dd>{$(r.carryIn)}</dd>
          </div>
          <div>
            <dt>Renovación estimada</dt>
            <dd>{$(Math.max(0, r.due))}</dd>
          </div>
          <div>
            <dt>Saldo para futuras cuotas</dt>
            <dd>{$(r.carryOut)}</dd>
          </div>
        </dl>
      </div>
    </details>
  );
}

export function Membresias({ s, send }) {
  const [past, setPast] = useState('');
  const [shop, setShop] = useState(null);
  const detail = useRef(null);
  const admin = s.role === 'Superadmin';
  if (!s.monthly || (!admin && s.role !== 'Responsable')) return null;
  // Los sondeos reemplazan monthly. Conservar solo la selección para no mostrar importes viejos.
  const { monthly } = s;
  const view = monthly.history.find((m) => m.period === past) ?? monthly;
  const current = view === monthly;
  const { plans } = monthly;
  const { rows, period } = view;
  const row = admin ? (rows.find((r) => r.i === shop) ?? rows[0]) : rows.find((r) => r.i === s.i);
  const planLabel = row && <span className="membership-plan">Plan {planName(plans, row.plan)}</span>;
  return (
    <section className="membership">
      <div className="membership-tools">
        <div>
          <h2>{admin ? 'Resumen de la red' : 'Reporte mensual'}</h2>
          {admin ? (
            <small>
              {rows.filter((r) => r.visits > 0).length} de {rows.length} puestos con actividad ·{' '}
              {num(total(rows, 'visits'))} compras
            </small>
          ) : (
            planLabel
          )}
        </div>
        <select
          aria-label="Mes del reporte"
          value={current ? '' : period}
          onChange={(e) => setPast(e.target.value)}
        >
          <option value="">{monthName(monthly.period)} · en curso</option>
          {monthly.history.map((m) => (
            <option key={m.period} value={m.period}>
              {monthName(m.period)} · cerrado
            </option>
          ))}
        </select>
        {admin && (
          <button className="soft" type="button" onClick={() => download(view, plans)}>
            Descargar CSV
          </button>
        )}
      </div>
      {admin && (
        <>
          <Indicators rows={rows} />
          <Compare
            rows={rows}
            plans={plans}
            selected={row?.i}
            choose={(i) => {
              setShop(i);
              detail.current?.focus({ preventScroll: true });
              detail.current?.scrollIntoView({ block: 'start' });
            }}
          />
        </>
      )}
      {row ? (
        <>
          {admin && (
            <div className="membership-shop" ref={detail} tabIndex={-1}>
              <h3>Detalle por puesto</h3>
              <select
                aria-label="Detalle por puesto"
                value={row.i}
                onChange={(e) => setShop(Number(e.target.value))}
              >
                {rows.map((r) => (
                  <option key={r.i} value={r.i}>
                    {no(r.i)} · {r.name}
                  </option>
                ))}
              </select>
              {planLabel}
            </div>
          )}
          {row.corte && (
            <small>El reporte de este mes cuenta los movimientos desde el alta de la membresía.</small>
          )}
          <Indicators rows={[row]} />
          <div className="membership-sheet">
            <Quota row={row} current={current} />
            <Promotions promos={row.promos} />
          </div>
          <Activity row={row} />
          {admin && current && row.managed && (
            <small>Este puesto ya tiene historial de cobros. Gestioná su membresía desde Cobros.</small>
          )}
          {admin && current && !row.managed && (
            <PlanEditor
              key={period + '-' + row.i + '-' + row.plan}
              row={row}
              plans={plans}
              period={period}
              send={send}
            />
          )}
          {admin && <Settlement rows={rows} row={row} />}
        </>
      ) : (
        <small>Sin información para este mes.</small>
      )}
    </section>
  );
}
