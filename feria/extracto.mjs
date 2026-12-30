// Los importes del formulario y del extracto vienen en pesos, sin miles.
export function centavos(raw) {
  if (!/^\d+([,.]\d{1,2})?$/.test(raw.trim())) return 0;
  const [pesos, dec = ''] = raw.trim().split(/[,.]/);
  const n = Number(pesos) * 100 + Number(dec.padEnd(2, '0'));
  return Number.isSafeInteger(n) ? n : 0;
}

export const operacionValida = (id) => /^[A-Za-z0-9._/-]{3,80}$/.test(id);

// Formato acotado del ensayo. Ninguno de los cuatro campos admite saltos
// de línea ni punto y coma, incluso al exportar entre comillas desde Excel.
function campos(linea) {
  const valores = linea.split(';').map((v) =>
    v
      .trim()
      .replace(/^"([^"]*)"$/, '$1')
      .trim(),
  );
  if (valores.length !== 4 || valores.some((v) => !v || v.includes('"'))) {
    throw Error('Cada fila debe tener cuatro campos separados por punto y coma.');
  }
  return valores;
}

export function buscarTransferencia(csv, orden, hoy) {
  const lineas = csv
    .trim()
    .split(/\r\n?|\n/)
    .filter((s) => s.trim());
  if (!lineas.length || campos(lineas[0]).join(';').toLowerCase() !== 'referencia;operacion;importe;fecha') {
    throw Error('Revisá los encabezados del extracto de ensayo.');
  }
  const movimientos = lineas.slice(1).map(campos);
  const coincidencias = movimientos.filter(([ref]) => ref.toUpperCase() === orden.ref.toUpperCase());
  if (!coincidencias.length) throw Error('El extracto no contiene la referencia de esta cuota.');
  if (coincidencias.length > 1) {
    throw Error('Hay varias filas para esta cuota. Revisá el extracto y registrá cada pago manualmente.');
  }
  const [, id, pesos, date] = coincidencias[0];
  if (!operacionValida(id)) throw Error('El número de operación del extracto es inválido.');
  if (movimientos.filter(([, op]) => op.toUpperCase() === id.toUpperCase()).length > 1) {
    throw Error('La operación figura más de una vez en el archivo. Revisá el extracto.');
  }
  const amount = centavos(pesos);
  if (!amount) throw Error('El importe debe ser positivo y estar en pesos, sin separador de miles.');
  const timestamp = Date.parse(date + 'T00:00:00Z');
  if (!Number.isFinite(timestamp) || new Date(timestamp).toISOString().slice(0, 10) !== date) {
    throw Error('Usá una fecha válida en formato AAAA-MM-DD.');
  }
  if (date < orden.issuedDate || date > hoy) {
    throw Error('La fecha debe estar entre la emisión de la cuota y hoy.');
  }
  return { id, amount, date };
}
