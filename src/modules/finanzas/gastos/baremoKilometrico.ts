// Barème kilométrique 2026 (voitures), taux par km pour la tranche jusqu'à 5.000 km/an — inchangé par
// rapport à 2025 (source: legisocial.fr/reperes-sociaux/bareme-kilometrique-2026.html, vérifié 2026-08-16).
// Au-delà de 5.000 km/an la formule devient dégressive (barème par tranches) — non implémentée ici,
// peu probable pour l'usage ponctuel de visites techniques de Reformas Ordoñez ; si un jour un
// véhicule dépasse ce seuil, il faut compléter cette table avant de faire confiance au calcul.
export const TARIFA_KM_HASTA_5000: Record<number, number> = {
  3: 0.529,
  4: 0.606,
  5: 0.636,
  6: 0.665,
  7: 0.697,
};

// Restringido a la única opción real (Gabriel, 2026-09-08): el único vehículo usado para visitas
// es el Volkswagen Tiguan, 6 CV confirmados por su carte grise — de momento no hace falta ofrecer
// el resto de tramos del barème en el selector. TARIFA_KM_HASTA_5000 conserva la tabla completa
// (no solo por si se amplía esto luego, sino porque tarifaPorCv() la necesita igualmente).
export const CV_OPCIONES = [6] as const;

export function tarifaPorCv(cv: number): number {
  return TARIFA_KM_HASTA_5000[cv] ?? TARIFA_KM_HASTA_5000[7];
}

export function calcularIndemnizacionKm(km: number, cv: number): number {
  if (km <= 0) return 0;
  return Math.round(km * tarifaPorCv(cv) * 100) / 100;
}

/** Punto al que medir los km de una visita: sus coordenadas o, si se creó sin ellas (visitas dadas de
 * alta fuera del formulario), su dirección escrita. Solo vale con código postal: con «Sin dirección»
 * o una calle suelta Google podría medir hasta otro sitio. Null si no hay a dónde medir. */
export function destinoDeVisita(v: {
  lat: number | null;
  lng: number | null;
  direccion: string | null;
}): string | { lat: number; lng: number } | null {
  if (v.lat != null && v.lng != null) return { lat: v.lat, lng: v.lng };
  return v.direccion && /\b\d{5}\b/.test(v.direccion) ? v.direccion : null;
}

/** Km hasta una dirección escrita, comprobando que Google ha entendido el mismo sitio: con una calle de
 * Lasarte-Oria medía hasta Zumarraga (caso real 2026-12-29). Si el código postal devuelto no es el
 * pedido, mide hasta el municipio (`aproximado`); si tampoco coincide, null. */
export async function kmHastaDireccion(
  direccion: string,
  medir: (destino: string) => Promise<{ km: number; direccion: string } | null>,
): Promise<{ km: number; aproximado: boolean } | null> {
  const cp = direccion.match(/\b\d{5}\b/);
  if (!cp) return null;
  const exacta = await medir(direccion);
  if (exacta?.direccion.includes(cp[0])) return { km: exacta.km, aproximado: false };
  const municipio = await medir(direccion.slice(cp.index));
  if (municipio?.direccion.includes(cp[0])) return { km: municipio.km, aproximado: true };
  return null;
}
