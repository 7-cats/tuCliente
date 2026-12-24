export class ErrorApi extends Error {
  constructor(status, mensaje) { super(mensaje); this.status = status; }
}
export function exigir(condicion, status, mensaje) {
  if (!condicion) throw new ErrorApi(status, mensaje);
}
