import { exigir } from '../server/error-api.mjs';

// El piloto tiene un único extracto de ensayo. Una referencia identifica una
// transferencia en toda la red, aun si se rechaza o el banco la revierte.
export async function instalarPagos(tx) {
  await tx.query(`CREATE TABLE IF NOT EXISTS piloto.feria_pagos (
    id text PRIMARY KEY CHECK(id ~ '^[A-Z0-9._/-]{3,80}$'),
    ref text NOT NULL REFERENCES piloto.feria_cuotas(ref),
    amount bigint NOT NULL CHECK (amount BETWEEN 1 AND 9007199254740991),
    date date NOT NULL,
    state text NOT NULL CHECK (state IN ('review','applied','rejected','reversed')),
    registrado timestamptz NOT NULL,
    verificado timestamptz,
    revertido timestamptz,
    CHECK ((state IN ('applied','reversed')) = (verificado IS NOT NULL)),
    CHECK ((state = 'reversed') = (revertido IS NOT NULL))
  )`);
  await tx.query('CREATE INDEX IF NOT EXISTS feria_pagos_orden ON piloto.feria_pagos(ref,state)');
  await tx.query(`CREATE TABLE IF NOT EXISTS piloto.feria_pagos_eventos (
    numero bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    ref text NOT NULL REFERENCES piloto.feria_cuotas(ref),
    actor_id text REFERENCES piloto.cuentas(id),
    fecha timestamptz NOT NULL,
    kind text NOT NULL,
    titulo text NOT NULL,
    detalle text NOT NULL,
    amount bigint,
    interno boolean NOT NULL,
    pago_id text REFERENCES piloto.feria_pagos(id),
    nota text,
    seguimiento date,
    cierra_gestion boolean NOT NULL DEFAULT false
  )`);
  await tx.query(`CREATE INDEX IF NOT EXISTS feria_pagos_historia
    ON piloto.feria_pagos_eventos(ref,numero DESC)`);
}

// Historial aditivo. Una corrección se registra como un nuevo evento relacionado
// con el movimiento original y nunca reemplaza el hecho acreditado.
export async function registrarEvento(
  tx,
  ref,
  actorId,
  fecha,
  {
    kind,
    text,
    detail = '',
    amount = null,
    internal = false,
    pago = null,
    nota = null,
    seguimiento = null,
    cierraGestion = false,
  },
) {
  await tx.query(
    `INSERT INTO piloto.feria_pagos_eventos
       (ref,actor_id,fecha,kind,titulo,detalle,amount,interno,pago_id,nota,seguimiento,cierra_gestion)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)`,
    [ref, actorId, fecha, kind, text, detail, amount, internal, pago, nota, seguimiento, cierraGestion],
  );
}

function dia(valor) {
  const formato = typeof valor === 'string' && /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(valor);
  const fecha = formato && new Date(valor + 'T00:00:00Z');
  exigir(
    fecha && Number.isFinite(+fecha) && fecha.toISOString().slice(0, 10) === valor,
    400,
    'Ingresá una fecha válida.',
  );
  return valor;
}

function referencia(valor) {
  const id = typeof valor === 'string' ? valor.trim() : '';
  exigir(/^[A-Za-z0-9._/-]{3,80}$/.test(id), 400, 'Revisá la referencia del extracto.');
  return id.toUpperCase();
}

function texto(valor, maximo = 240, opcional = false) {
  if (opcional && valor == null) return '';
  const t = typeof valor === 'string' && valor.isWellFormed() ? valor.trim().replace(/\s+/gu, ' ') : null;
  exigir(
    t !== null && (opcional || t) && !/\p{Cc}/u.test(t) && [...t].length <= maximo,
    400,
    `Revisá el texto. Usá hasta ${maximo} caracteres.`,
  );
  return t;
}

// El llamador valida el alcance del puesto, bloquea la cuenta, comprueba la
// versión y escribe el resultado financiero en la misma transacción.
export async function gestionarPago(tx, { actor, admin, order, datos, fecha, today }) {
  const { ref, remaining } = order;
  const { kind } = datos;
  const evento = (e) => registrarEvento(tx, ref, actor.id, fecha, { kind, ...e });
  const exigirPendiente = () => exigir(remaining > 0, 409, 'La cuota ya está cubierta.');
  // El aviso del comercio permite registrar el movimiento que lo justifica.
  // Una transferencia observada sí bloquea otra alta sobre la misma orden.
  const exigirSinObservada = async () => {
    const pendientes = await tx.query(
      "SELECT 1 FROM piloto.feria_pagos WHERE ref=$1 AND state='review' LIMIT 1",
      [ref],
    );
    exigir(!pendientes.rows.length, 409, 'Primero resolvé la transferencia en revisión.');
  };
  const aplicar = (id, amount, nota) => {
    exigir(Number.isSafeInteger(order.paid + amount), 400, 'El importe supera el límite admitido.');
    return evento({
      text: 'Transferencia acreditada',
      detail: 'Verificada contra el extracto de ensayo.',
      amount,
      pago: id,
      nota,
      cierraGestion: amount >= remaining,
    });
  };

  if (kind === 'report' || kind === 'claim') {
    exigir(
      !admin && actor.local_id && actor.gestiona_promociones,
      403,
      'Solo el responsable puede informar un pago.',
    );
    exigirPendiente();
    exigir(!order.review && !order.reported, 409, 'Ya hay una verificación en curso.');
    if (kind === 'claim')
      return evento({ text: 'Diferencia informada por el comercio', detail: texto(datos.note) });
    return evento({
      text: 'Aviso de pago recibido',
      detail: 'Pendiente de verificación.',
      nota: texto(datos.note),
    });
  }
  exigir(admin && actor.id === 'superadmin', 403, 'Solo Seven Cats puede gestionar las cobranzas.');
  switch (kind) {
    case 'resolve':
      exigir(order.claim, 409, 'No hay una diferencia pendiente de respuesta.');
      return evento({ text: 'Respuesta de Seven Cats', detail: texto(datos.note) });
    case 'payment': {
      exigir(!order.claim, 409, 'Primero respondé el reclamo del comercio.');
      const id = referencia(datos.id);
      const { amount, observed } = datos;
      exigirPendiente();
      await exigirSinObservada();
      exigir(typeof observed === 'boolean', 400, 'Indicá si el movimiento requiere revisión.');
      exigir(Number.isSafeInteger(amount) && amount > 0, 400, 'Ingresá un importe positivo en centavos.');
      const date = dia(datos.date);
      exigir(
        date >= order.issuedDate && date <= today,
        400,
        'La fecha del movimiento está fuera de la vigencia de la orden.',
      );
      const alta = await tx.query(
        `INSERT INTO piloto.feria_pagos(id,ref,amount,date,state,registrado,verificado)
         VALUES($1,$2,$3,$4,$5,$6,$7) ON CONFLICT(id) DO NOTHING RETURNING id`,
        [id, ref, amount, date, observed ? 'review' : 'applied', fecha, observed ? null : fecha],
      );
      exigir(alta.rows.length, 409, 'La referencia ya está registrada. Revisá los movimientos del extracto.');
      if (!observed) return aplicar(id, amount);
      return evento({
        kind: 'observed',
        text: 'Transferencia en revisión',
        detail: 'El importe aún no se aplicó a la cuota.',
        amount,
        pago: id,
      });
    }
    case 'verify':
    case 'reject':
    case 'reverse': {
      const pago = referencia(datos.id);
      const nota = texto(datos.note);
      const state = { verify: 'applied', reject: 'rejected', reverse: 'reversed' }[kind];
      const anterior = kind === 'reverse' ? 'applied' : 'review';
      const { rows } = await tx.query(
        `UPDATE piloto.feria_pagos SET state=$1,
           verificado=CASE WHEN $1='applied' THEN $2 ELSE verificado END,
           revertido=CASE WHEN $1='reversed' THEN $2 ELSE revertido END
         WHERE ref=$3 AND id=$4 AND state=$5 RETURNING amount`,
        [state, fecha, ref, pago, anterior],
      );
      exigir(rows.length, 409, 'La transferencia no corresponde a esta orden o ya cambió su estado.');
      const amount = Number(rows[0].amount);
      if (kind === 'verify') return aplicar(pago, amount, nota);
      if (kind === 'reject')
        return evento({ text: 'Transferencia descartada', detail: 'No se aplicó a esta cuota.', pago, nota });
      return evento({
        text: 'Reversión bancaria',
        detail: 'Se actualizó el saldo de la cuota.',
        amount: -amount,
        pago,
        nota,
      });
    }
    case 'dismiss': {
      exigir(order.reported, 409, 'No hay un aviso pendiente de verificación.');
      await exigirSinObservada();
      return evento({
        text: 'Revisión del aviso finalizada',
        detail: 'No se encontró una acreditación para la cuota.',
        nota: texto(datos.note),
      });
    }
    case 'follow': {
      exigirPendiente();
      const seguimiento = dia(datos.date);
      exigir(seguimiento >= today, 400, 'La próxima gestión debe ser hoy o más adelante.');
      return evento({
        text: texto(datos.result, 80),
        detail: 'Próxima gestión el ' + seguimiento,
        nota: texto(datos.note, 240, true),
        seguimiento,
        internal: true,
      });
    }
    case 'reminder':
      exigirPendiente();
      exigir(
        !order.review && !order.reported,
        409,
        'Los recordatorios están en pausa mientras se verifica el pago.',
      );
      return evento({
        text: 'Recordatorio preparado',
        detail: 'Vista previa sin envío externo.',
        internal: true,
      });
    default:
      exigir(false, 400, 'La acción de cobro no es válida.');
  }
}

// Solo se solicitan las órdenes ya autorizadas. Los datos internos se excluyen
// en la consulta del comercio, incluso en los eventos que comparte con la red.
export async function actividadPagos(tx, refs, admin) {
  const porRef = new Map(
    refs.map((ref) => [
      ref,
      {
        events: [],
        reported: false,
        claim: false,
        review: false,
        ...(admin && { payments: [], follow: null }),
      },
    ]),
  );
  if (!refs.length) return porRef;
  const { rows } = await tx.query(
    `SELECT ref,kind,fecha,titulo,detalle,amount,interno,cierra_gestion,
       CASE WHEN $2 THEN nota END AS nota,
       CASE WHEN $2 THEN pago_id END AS pago,
       CASE WHEN $2 THEN to_char(seguimiento,'YYYY-MM-DD') END AS proxima
     FROM piloto.feria_pagos_eventos
     WHERE ref=ANY($1::text[]) AND ($2 OR NOT interno)
     ORDER BY numero ASC`,
    [refs, admin],
  );
  for (const e of rows) {
    const a = porRef.get(e.ref);
    if (e.kind === 'report') a.reported = true;
    if (e.kind === 'claim' || e.kind === 'resolve') a.claim = e.kind === 'claim';
    if (['payment', 'verify', 'reject', 'dismiss'].includes(e.kind)) a.reported = false;
    if (admin && e.proxima) a.follow = { result: e.titulo, date: e.proxima };
    if (admin && e.cierra_gestion) a.follow = null;
    a.events.push({
      kind: e.kind,
      at: new Date(e.fecha).toISOString(),
      text: e.titulo,
      detail: [e.detalle, e.pago, e.nota].filter(Boolean).join(' · '),
      amount: e.amount === null ? null : Number(e.amount),
      internal: e.interno,
    });
  }
  for (const a of porRef.values()) {
    a.events.reverse();
    a.review = a.reported || a.claim;
  }
  const pagos = await tx.query(
    admin
      ? `SELECT ref,id,amount,to_char(date,'YYYY-MM-DD') AS dia,state FROM piloto.feria_pagos
          WHERE ref=ANY($1::text[]) ORDER BY registrado DESC,id`
      : "SELECT DISTINCT ref FROM piloto.feria_pagos WHERE ref=ANY($1::text[]) AND state='review'",
    [refs],
  );
  for (const p of pagos.rows) {
    const a = porRef.get(p.ref);
    if (admin) a.payments.push({ id: p.id, amount: Number(p.amount), date: p.dia, state: p.state });
    if (!admin || p.state === 'review') a.review = true;
  }
  return porRef;
}
