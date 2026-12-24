export function normalizarDni(valor) {
  if (typeof valor !== 'string' && !Number.isSafeInteger(valor)) return null;
  const texto = String(valor).trim();
  if (!/^(?:\d{1,8}|\d{1,3}(?:\.\d{3}){1,2})$/.test(texto)) return null;
  const digitos = texto.replaceAll('.', '');
  if (digitos.length > 8 || Number(digitos) === 0) return null;
  return String(Number(digitos));
}
