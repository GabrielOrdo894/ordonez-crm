// Búsqueda de empresas francesas por nombre o SIRET/SIREN — API pública "Recherche d'entreprises"
// del gobierno francés (recherche-entreprises.api.gouv.fr), gratuita, sin clave, con CORS abierto
// (`access-control-allow-origin: *`, verificado 2026-08-22), pensada para llamarse directo desde
// el navegador. Agrega el registro Sirene del INSEE. La API NO devuelve el número de TVA
// intracommunautaire en ningún campo del payload (comprobado con una petición real antes de
// escribir esto). Desde 2026-12-10 se calcula a partir del SIREN con la fórmula oficial
// (tvaIntracomDesdeSiren) y queda editable: es el número que corresponde a ese SIREN, pero solo
// vale si la empresa está dada de alta en la TVA.
export type EmpresaFrancia = {
  siren: string;
  siret: string;
  nombre: string;
  direccion: string;
};

type RespuestaBusqueda = {
  results?: Array<{
    siren: string;
    nom_complet: string | null;
    siege?: { siret?: string; adresse?: string | null } | null;
  }>;
};

/** Número de TVA intracomunitaria francés de un SIREN (o de un SIRET: se usan sus 9 primeras
 * cifras): FR + clave + SIREN, con clave = (12 + 3 × (SIREN mod 97)) mod 97 en dos cifras. */
export function tvaIntracomDesdeSiren(sirenOSiret: string): string | null {
  const digitos = sirenOSiret.replace(/\s/g, '');
  if (!/^\d{9}(\d{5})?$/.test(digitos)) return null;
  const siren = digitos.slice(0, 9);
  const clave = (12 + 3 * (Number(siren) % 97)) % 97;
  return `FR${String(clave).padStart(2, '0')}${siren}`;
}

export async function buscarEmpresasFrancia(query: string): Promise<EmpresaFrancia[]> {
  const q = query.trim();
  if (q.length < 3) return [];
  const res = await fetch(`https://recherche-entreprises.api.gouv.fr/search?q=${encodeURIComponent(q)}&limit=5`);
  if (!res.ok) throw new Error(`Búsqueda de empresas francesas falló (${res.status})`);
  const data = (await res.json()) as RespuestaBusqueda;
  return (data.results ?? []).map((r) => ({
    siren: r.siren,
    siret: r.siege?.siret ?? '',
    nombre: r.nom_complet ?? '',
    direccion: r.siege?.adresse ?? '',
  }));
}
