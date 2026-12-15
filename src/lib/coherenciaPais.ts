// Coherencia de país en los presupuestos (2026-12-15).
//
// El país de un presupuesto decide la entidad (EURL en Francia / Ricardo en España), el IVA y la
// cuenta bancaria del PDF. P-2026-0115 (obra en Guéthary) salió con la cuenta española porque un
// alta por SQL copió los datos bancarios de un presupuesto de España. Aquí está la verificación
// única: la cuenta impresa es siempre la del país del presupuesto, y el país del presupuesto se
// contrasta con el de la dirección de la obra y el de la visita.
//
// Esta lógica tiene su espejo en SQL (`pais_de_iban`, trigger `presupuestos_banco_segun_pais` y la
// vista `presupuestos_incoherencias`, migración 20261215185315): si cambias una, cambia la otra.
import type { EntidadPais } from './pdfEmpresa';

export type Pais = 'España' | 'Francia';

/** País de un IBAN por su prefijo (ES / FR); null si no hay IBAN o es de otro país. */
export function paisDeIban(iban: string | null | undefined): Pais | null {
  const prefijo = (iban ?? '').replace(/\s+/g, '').slice(0, 2).toUpperCase();
  if (prefijo === 'ES') return 'España';
  if (prefijo === 'FR') return 'Francia';
  return null;
}

const quitarAcentos = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '');

// Municipios de la zona de trabajo, por si la dirección no lleva el país escrito.
const MUNICIPIOS_FRANCIA = [
  'hendaye', 'hendaya', 'urrugne', 'urruna', 'ciboure', 'ziburu', 'socoa', 'saint-jean-de-luz',
  'san juan de luz', 'donibane lohizune', 'guethary', 'bidart', 'biarritz', 'anglet', 'bayonne',
  'baiona', 'ascain', 'sare', 'saint-pee-sur-nivelle', 'ahetze', 'arbonne', 'biriatou',
];
const MUNICIPIOS_ESPANA = [
  'irun', 'hondarribia', 'fuenterrabia', 'donostia', 'san sebastian', 'pasaia', 'pasajes',
  'errenteria', 'renteria', 'oiartzun', 'lezo', 'hernani', 'lasarte', 'behobia', 'behea',
  'zarautz', 'tolosa', 'andoain', 'usurbil', 'astigarraga',
];

/**
 * País de una dirección escrita: primero por el nombre del país o de la provincia, luego por el
 * código postal de la zona (64xxx / 40xxx Francia; 20xxx / 31xxx / 48xxx España) y por último por el
 * municipio. Null si no se puede saber: en ese caso no se avisa de nada.
 */
export function paisDeDireccion(direccion: string | null | undefined): Pais | null {
  const d = quitarAcentos((direccion ?? '').toLowerCase());
  if (!d.trim()) return null;
  const esFrancia = /\b(france|francia|frantzia|pyrenees-atlantiques)\b/.test(d);
  const esEspana = /\b(espana|espagne|spain|gipuzkoa|guipuzcoa|navarra|nafarroa|bizkaia|vizcaya)\b/.test(d);
  if (esFrancia !== esEspana) return esFrancia ? 'Francia' : 'España';
  if (esFrancia && esEspana) return null;

  const cp = d.match(/\b(\d{2})\d{3}\b/)?.[1];
  if (cp === '64' || cp === '40') return 'Francia';
  if (cp === '20' || cp === '31' || cp === '48') return 'España';

  const contiene = (m: string) => new RegExp(`(^|[^a-z])${m}([^a-z]|$)`).test(d);
  const fr = MUNICIPIOS_FRANCIA.some(contiene);
  const es = MUNICIPIOS_ESPANA.some(contiene);
  if (fr !== es) return fr ? 'Francia' : 'España';
  return null;
}

type DatosBanco = {
  banco_titular?: string | null;
  banco_nombre?: string | null;
  banco_iban?: string | null;
  banco_bic?: string | null;
};

/** La cuenta guardada en el presupuesto vale solo si es del mismo país que el presupuesto. */
export function cuentaGuardadaValida(p: DatosBanco & { pais: string | null }): boolean {
  if (!p.banco_iban) return true;
  const paisCuenta = paisDeIban(p.banco_iban);
  return paisCuenta === null || paisCuenta === (p.pais === 'Francia' ? 'Francia' : 'España');
}

/**
 * Entidad con la cuenta que se imprime: la guardada en el presupuesto si es de su país; si no
 * (o si no hay ninguna), la de la entidad del país. Único punto para PDF, vista previa y formulario.
 */
export function entidadConCuenta(
  entidad: EntidadPais | undefined,
  p: DatosBanco & { pais: string | null },
): EntidadPais {
  const base = entidad ?? {};
  const usarGuardada = cuentaGuardadaValida(p);
  return {
    ...base,
    nombre_titular: (usarGuardada && p.banco_titular) || base.nombre_titular || '',
    banco: (usarGuardada && p.banco_nombre) || base.banco || '',
    iban: (usarGuardada && p.banco_iban) || base.iban || '',
    bic: (usarGuardada && p.banco_bic) || base.bic || '',
  };
}

export type AvisoCoherencia = {
  codigo: 'cuenta_otro_pais' | 'direccion_otro_pais' | 'visita_otro_pais' | 'frances_en_espana';
  /** 'error': el documento saldría mal o a la entidad equivocada; 'aviso': revisar. */
  gravedad: 'error' | 'aviso';
  texto: string;
};

const ultimos4 = (iban: string) => iban.replace(/\s+/g, '').slice(-4);

/**
 * Irregularidades de país de un presupuesto. `visita` es la visita enlazada, si la hay.
 * La dirección de la obra manda: si dice Francia y el presupuesto es de España (o al revés), la
 * entidad, el IVA y la cuenta del documento están mal.
 */
export function verificarCoherenciaPais(
  p: DatosBanco & {
    pais: string | null;
    idioma: string | null;
    cliente_dir: string | null;
  },
  visita?: { pais: string | null; direccion: string | null } | null,
): AvisoCoherencia[] {
  const avisos: AvisoCoherencia[] = [];
  const pais: Pais = p.pais === 'Francia' ? 'Francia' : 'España';
  const otro: Pais = pais === 'Francia' ? 'España' : 'Francia';

  const paisObra = paisDeDireccion(p.cliente_dir) ?? paisDeDireccion(visita?.direccion);
  if (paisObra && paisObra !== pais) {
    avisos.push({
      codigo: 'direccion_otro_pais',
      gravedad: 'error',
      texto: `La obra está en ${paisObra} según su dirección, pero el presupuesto es de ${pais}: saldría con la entidad, el IVA y la cuenta de ${pais}.`,
    });
  }

  const paisVisita = visita?.pais === 'Francia' || visita?.pais === 'España' ? visita.pais : null;
  if (paisVisita && paisVisita !== pais && paisVisita !== paisObra) {
    avisos.push({
      codigo: 'visita_otro_pais',
      gravedad: 'aviso',
      texto: `La visita está marcada en ${paisVisita} y el presupuesto en ${pais}.`,
    });
  }

  if (p.banco_iban && paisDeIban(p.banco_iban) === otro) {
    avisos.push({
      codigo: 'cuenta_otro_pais',
      gravedad: 'error',
      texto: `Tenía guardada una cuenta de ${otro} (…${ultimos4(p.banco_iban)}) en un presupuesto de ${pais}. El PDF ya usa la cuenta de ${pais}; corrige el dato al editarlo.`,
    });
  }

  if (p.idioma === 'Français' && pais === 'España') {
    avisos.push({
      codigo: 'frances_en_espana',
      gravedad: 'aviso',
      texto: 'Documento en francés con la entidad y la cuenta españolas: comprueba que la obra está de verdad en España.',
    });
  }

  return avisos;
}
