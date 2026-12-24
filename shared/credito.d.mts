export const SELLO_CENTAVOS: number;
export const MAX_PAGO_CENTAVOS: number;
export function calcularCredito(pagado: number): { aporte: number; comision: number; credito: number };
export function leerPesos(texto: string): number | null;
