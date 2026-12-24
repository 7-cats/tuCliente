// Prototipo de cobros. Solo se instala desde el ensayo o las pruebas en memoria.
// No hay una ruta HTTP que acepte transferencias ni un cliente bancario configurado.
import { createHash } from 'node:crypto';
import { exigir } from './error-api.mjs';

const cuit = valor => typeof valor === 'string' && /^\d{11}$/.test(valor);
const destino = valor => typeof valor === 'string' && /^\d{22}$/.test(valor);

function soloEnsayo(db) {
  if (!db.enMemoria) throw new Error('La conciliación de prueba requiere una base en memoria.');
}

export async function instalarConciliacion(db) {
  soloEnsayo(db);
  await db.transaction(async tx => {
    await tx.query(`CREATE TABLE piloto.cobros_ensayo (
      periodo text NOT NULL, local_id text NOT NULL, cvu text NOT NULL UNIQUE,
      cuit_origen text NOT NULL, cuit_receptor text NOT NULL, desde timestamptz NOT NULL,
      PRIMARY KEY (periodo,local_id), FOREIGN KEY (periodo,local_id) REFERENCES piloto.extractos
    )`);
    await tx.query(`CREATE TABLE piloto.ingresos_ensayo (
      operacion text PRIMARY KEY, huella text NOT NULL, periodo text, local_id text,
      estado text NOT NULL CHECK (estado IN ('revision','aplicada')), motivo text NOT NULL,
      observado timestamptz NOT NULL, alerta text,
      FOREIGN KEY (periodo,local_id) REFERENCES piloto.cobros_ensayo
    )`);
    // Mantener la identidad técnica separada de una conciliación manual del piloto.
    await tx.query(`ALTER TABLE piloto.transferencias ALTER COLUMN admin_id DROP NOT NULL,
      ADD COLUMN verificacion text UNIQUE REFERENCES piloto.ingresos_ensayo(operacion),
      ADD CONSTRAINT responsable_unico CHECK ((admin_id IS NULL) <> (verificacion IS NULL))`);
  });
}

// Se invoca tras recibir el destino de la orden del proveedor. El llamante no
// elige el importe ni el CUIT pagador. Ambos salen de los datos del servidor.
export async function asignarCobro(db, { periodo, localId, cvu, cuitReceptor, desde }) {
  soloEnsayo(db);
  exigir(destino(cvu) && cuit(cuitReceptor) && desde instanceof Date && Number.isFinite(+desde),
    400, 'Revisá el destino, el CUIT receptor y la fecha de alta.');
  return db.transaction(async tx => {
    const fila = (await tx.query(`SELECT l.cuit, c.emitido, e.extracto, t.referencia
      FROM piloto.extractos e JOIN piloto.cierres c USING(periodo)
      JOIN piloto.locales l ON l.id=e.local_id LEFT JOIN piloto.transferencias t USING(periodo,local_id)
      WHERE e.periodo=$1 AND e.local_id=$2 FOR UPDATE OF e`, [periodo,localId])).rows[0];
    exigir(fila && Number.isSafeInteger(fila.extracto.neto) && fila.extracto.neto > 0 && !fila.referencia,
      409, 'Solo se puede cobrar un saldo deudor pendiente de un cierre emitido.');
    exigir(cuit(fila.cuit) && desde >= new Date(fila.emitido), 409, 'Falta el CUIT del comercio o la orden es anterior al cierre.');
    const claves = [periodo,localId,cvu,fila.cuit,cuitReceptor,desde.toISOString()];
    await tx.query(`INSERT INTO piloto.cobros_ensayo (periodo,local_id,cvu,cuit_origen,cuit_receptor,desde)
      VALUES ($1,$2,$3,$4,$5,$6) ON CONFLICT DO NOTHING`, claves);
    const orden = (await tx.query(`SELECT 1 FROM piloto.cobros_ensayo WHERE periodo=$1 AND local_id=$2
      AND cvu=$3 AND cuit_origen=$4 AND cuit_receptor=$5 AND desde=$6`, claves)).rows[0];
    exigir(orden, 409, 'El cierre o el destino ya tienen otra asignación.');
    return { periodo, localId, centavos: fila.extracto.neto };
  });
}

function motivoRevision(m, orden, id, ahora) {
  if (m.id !== id) return 'La consulta devolvió otra operación.';
  if (m.estado !== 'acreditada' || m.direccion !== 'entrada') return 'No es una entrada acreditada.';
  if (!orden) return 'El destino no identifica una liquidación.';
  if (m.cuitReceptor !== orden.cuit_receptor) return 'El titular de la cuenta receptora no coincide.';
  if (m.cuitOrigen !== orden.cuit_origen) return 'El titular de origen no coincide con el comercio.';
  if (m.moneda !== 'ARS') return 'La operación no está en pesos argentinos.';
  if (!Number.isSafeInteger(m.centavos) || m.centavos <= 0) return 'Importe inválido.';
  if (typeof m.fecha !== 'string' || !/(Z|[+-]\d\d:\d\d)$/.test(m.fecha) ||
      !Number.isFinite(Date.parse(m.fecha)) || Date.parse(m.fecha) < +new Date(orden.desde) ||
      Date.parse(m.fecha) > +ahora) return 'Fecha de acreditación fuera de la vigencia de la orden.';
  if (m.centavos < orden.extracto.neto) return 'Pago parcial. Revisar el faltante antes de saldar.';
  if (m.centavos > orden.extracto.neto) return 'Pago en exceso. Revisar el excedente.';
  return null;
}

const pendiente = { estado: 'pendiente', motivo: 'Falta la confirmación del proveedor. Volver a consultar.' };

// Un aviso solo aporta el ID. El adaptador de confianza debe consultar la
// operación en origen y normalizarla. Nunca pasar el cuerpo del webhook aquí.
export async function verificarIngreso(db, proveedor, id, ahora = new Date()) {
  soloEnsayo(db);
  exigir(typeof id === 'string' && /^[A-Za-z0-9_-]{1,72}$/.test(id) &&
    ahora instanceof Date && Number.isFinite(+ahora), 400, 'Revisá el ID y la hora de consulta.');
  // La consulta externa ocurre antes de bloquear filas. Un error transitorio
  // se propaga al trabajador para reintentar sin persistir una acreditación.
  const m = await proveedor.consultar(id);
  if (m == null || (m.estado === 'pendiente' && m.id === id)) return { ...pendiente };
  const huella = createHash('sha256').update(JSON.stringify([m.id,m.estado,m.direccion,m.cvu,
    m.cuitReceptor,m.cuitOrigen,m.moneda,m.centavos,m.fecha])).digest('hex');
  return db.transaction(async tx => {
    await tx.query('SELECT pg_advisory_xact_lock(21744,hashtext($1))', [id]);
    const anterior = (await tx.query('SELECT * FROM piloto.ingresos_ensayo WHERE operacion=$1', [id])).rows[0];
    if (anterior) {
      const asociado = anterior.local_id ? { periodo: anterior.periodo, localId: anterior.local_id } : {};
      if (anterior.huella !== huella || anterior.alerta) {
        const motivo = 'La operación cambió. Revisar posible reversión sin borrar el registro inicial.';
        await tx.query('UPDATE piloto.ingresos_ensayo SET alerta=$2 WHERE operacion=$1', [id,motivo]);
        return { estado: 'revision', motivo, ...asociado };
      }
      return anterior.estado === 'aplicada'
        ? { estado: 'duplicada', motivo: 'La operación ya estaba conciliada.', ...asociado }
        : { estado: 'revision', motivo: anterior.motivo, ...asociado };
    }
    const orden = destino(m.cvu) && (await tx.query(`SELECT o.*, e.extracto
      FROM piloto.cobros_ensayo o JOIN piloto.extractos e USING(periodo,local_id)
      WHERE o.cvu=$1 FOR UPDATE OF o`, [m.cvu])).rows[0];
    const asociado = orden ? { periodo: orden.periodo, localId: orden.local_id } : {};
    const motivo = motivoRevision(m, orden, id, ahora);
    const resultado = motivo ? { estado: 'revision', motivo } :
      { estado: 'aplicada', motivo: 'Transferencia confirmada por el proveedor de prueba.' };
    await tx.query(`INSERT INTO piloto.ingresos_ensayo
      (operacion,huella,periodo,local_id,estado,motivo,observado) VALUES ($1,$2,$3,$4,$5,$6,$7)`,
      [id,huella,asociado.periodo ?? null,asociado.localId ?? null,resultado.estado,resultado.motivo,ahora.toISOString()]);
    if (!motivo) {
      const alta = await tx.query(`INSERT INTO piloto.transferencias
        (periodo,local_id,referencia,neto,registrado,verificacion)
        VALUES ($1,$2,$3,$4,$5,$6) ON CONFLICT DO NOTHING RETURNING referencia`,
        [orden.periodo,orden.local_id,'ENSAYO-' + id,m.centavos,ahora.toISOString(),id]);
      if (!alta.rows.length) {
        resultado.estado = 'revision';
        resultado.motivo = 'La deuda o la referencia ya estaba conciliada. Revisar el nuevo ingreso.';
        await tx.query("UPDATE piloto.ingresos_ensayo SET estado='revision', motivo=$2 WHERE operacion=$1",
          [id,resultado.motivo]);
      }
    }
    return { ...resultado, ...asociado };
  });
}
