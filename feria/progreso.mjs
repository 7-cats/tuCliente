import { S, catalogoInicial, peso } from './modelo.mjs';

// Los ensayos guardados antes del catálogo tenían un solo beneficio por puesto.
export function beneficios(p) {
  return p.offers ?? catalogoInicial(p);
}

export function progreso(cost, credit) {
  const meta = cost * S;
  const falta = Math.max(0, meta - credit);
  return {
    falta,
    porcentaje: ((meta - falta) * 100) / meta,
    mensaje: falta ? (falta === 100 ? 'Te falta ' : 'Te faltan ') + peso(falta) + ' de crédito' : '',
  };
}

export function catalogoVisitante(shops, credit) {
  // El orden estable conserva el número de puesto entre canjeables y en los empates.
  return shops
    .flatMap((shop, i) =>
      shop.active
        ? beneficios(shop)
            .filter((b) => b.offer)
            .map((b) => ({ i, shop, b, ...progreso(b.cost, credit) }))
        : [],
    )
    .sort((a, b) => a.falta - b.falta);
}
