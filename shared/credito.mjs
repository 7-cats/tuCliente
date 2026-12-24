export const SELLO_CENTAVOS = 50_000;
export const MAX_PAGO_CENTAVOS = 99_999_999_999;

export function calcularCredito(pagado) {
  if (!Number.isSafeInteger(pagado) || pagado < 1 || pagado > MAX_PAGO_CENTAVOS) {
    throw new RangeError('Ingresá un importe válido en pesos.');
  }
  const aporte = Math.floor((pagado + 10) / 20);
  const comision = Math.floor((aporte + 5) / 10);
  return { aporte, comision, credito: aporte - comision };
}

// La caja usa el formato argentino. Los puntos separan miles y la coma, centavos.
export function leerPesos(texto) {
  const valor = texto.trim();
  if (!/^(?:\d+|\d{1,3}(?:\.\d{3})+)(?:,\d{1,2})?$/.test(valor)) return null;
  const [entero, decimal = ''] = valor.replaceAll('.', '').split(',');
  const cents = Number(entero) * 100 + Number(decimal.padEnd(2, '0'));
  return Number.isSafeInteger(cents) && cents > 0 && cents <= MAX_PAGO_CENTAVOS ? cents : null;
}
