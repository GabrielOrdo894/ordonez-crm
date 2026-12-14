import { calcularTNS, importeCa3Declarada, remuneracionNetaParaCoste, type ConfigFn } from './calculos';

// Cálculos de presentación del rediseño «Base» de Fiscalidad (2026-12-14). No hay reglas fiscales
// nuevas: todo se apoya en calcularTNS, calcularIS y remuneracionNetaParaCoste de calculos.ts; aquí solo
// se reparte, se suma y se prepara lo que enseñan los gráficos.

const MESES = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];

export function nombreMes(mesISO: string) {
  return MESES[Number(mesISO.slice(5, 7)) - 1];
}

// Meses del ejercicio en los que hay sueldo: desde gerant_config.remuneracion_desde (o el inicio del
// ejercicio) hasta el cierre. 'YYYY-MM'.
export function mesesConSueldo(ejercicio: { inicio: string; fin: string }, desde: string | null): string[] {
  const inicio = (desde && desde > ejercicio.inicio ? desde : ejercicio.inicio).slice(0, 7);
  const fin = ejercicio.fin.slice(0, 7);
  const meses: string[] = [];
  let [a, m] = inicio.split('-').map(Number);
  while (`${a}-${String(m).padStart(2, '0')}` <= fin) {
    meses.push(`${a}-${String(m).padStart(2, '0')}`);
    m++;
    if (m > 12) {
      m = 1;
      a++;
    }
  }
  return meses;
}

export type MesSueldo = { mesISO: string; etiqueta: string; neto: number; pagado: boolean };

// Reparte el sueldo ya registrado en el libro (641) entre los primeros meses (tantos como sueldos
// mensuales configurados caben en lo registrado) y pone `sueldoMes` en los que faltan.
export function planSueldo(meses: string[], registrado: number, mensualConfigurado: number, sueldoMes: number): MesSueldo[] {
  const pagados = mensualConfigurado > 0 ? Math.min(meses.length, Math.round(registrado / mensualConfigurado)) : 0;
  return meses.map((mesISO, i) => ({
    mesISO,
    etiqueta: nombreMes(mesISO),
    pagado: i < pagados,
    neto: i < pagados ? registrado / pagados : Math.max(0, sueldoMes),
  }));
}

export const CONCEPTOS_URSSAF = [
  ['maladie', 'Enfermedad-maternidad'],
  ['indemnites', 'Indemnizaciones diarias'],
  ['retraiteBase', 'Jubilación básica'],
  ['retraiteComplementaire', 'Jubilación complementaria'],
  ['invaliditeDeces', 'Invalidez-fallecimiento'],
  ['allocationsFamiliales', 'Prestaciones familiares'],
  ['csgCrds', 'CSG-CRDS'],
  ['formation', 'Formación profesional'],
] as const;

export type ConceptoUrssaf = { clave: string; etiqueta: string; mensual: number };

// Cotisations de un sueldo neto mensual, como si se cobrara todo el año (calcularTNS sobre 12 meses),
// en importe mensual y por concepto (de mayor a menor; fuera los que no llegan a 0,50 €).
export function urssafDeSueldoMensual(sueldoMes: number, config: ConfigFn) {
  const tns = calcularTNS(Math.max(0, sueldoMes) * 12, config);
  const conceptos: ConceptoUrssaf[] = CONCEPTOS_URSSAF.map(([clave, etiqueta]) => ({ clave, etiqueta, mensual: tns.desglose[clave] / 12 }))
    .filter((c) => c.mensual > 0.5)
    .sort((a, b) => b.mensual - a.mensual);
  const mensual = tns.total / 12;
  return { mensual, conceptos, costeMensual: Math.max(0, sueldoMes) + mensual };
}

export type ParteReparto = { clave: string; etiqueta: string; importe: number };

// «¿En qué se va cada 100 € vendidos?»: cada parte en euros por cada 100 € de ventas y lo que falta
// (si las partes pasan de 100) o sobra.
export function repartoCienEuros(ventas: number, partes: ParteReparto[]) {
  const porCien = (x: number) => (ventas > 0 ? (x / ventas) * 100 : 0);
  const conPorCien = partes.map((p) => ({ ...p, porCien: porCien(p.importe) }));
  const total = conPorCien.reduce((s, p) => s + p.porCien, 0);
  return { partes: conPorCien, total, falta: Math.max(0, total - 100), sobra: Math.max(0, 100 - total) };
}

export type ParametrosCasa = {
  metodo: 'fija' | 'm2';
  locauxMes: number;
  telefonoMes: number;
  m2Empresa: number;
  m2Casa: number;
  taxeAnual: number;
  luzMes: number;
  internetMes: number;
  pctInternet: number;
};

// Gastos de la casa del gérant que paga la empresa: el importe fijo de gerant_config (indemnité de locaux
// + teléfono) o el coste real repartido (taxe foncière y luz por m², internet por % de uso, teléfono).
export function gastosCasa(p: ParametrosCasa, meses: number) {
  const ratio = p.m2Casa > 0 ? p.m2Empresa / p.m2Casa : 0;
  const desglose = {
    taxe: (p.taxeAnual / 12) * ratio,
    luz: p.luzMes * ratio,
    internet: (p.internetMes * p.pctInternet) / 100,
    telefono: p.telefonoMes,
  };
  const mensual = p.metodo === 'fija' ? p.locauxMes + p.telefonoMes : desglose.taxe + desglose.luz + desglose.internet + desglose.telefono;
  return { ratio, desglose, mensual, total: mensual * meses };
}

// Sueldo neto máximo del año sin que la empresa pierda dinero: lo que queda tras gastos (disponible)
// se reparte en neto + sus cotisations (remuneracionNetaParaCoste); menos lo ya pagado, entre los meses
// que faltan.
export function maximoSueldoSinPerdidas(disponible: number, yaPagado: number, mesesPendientes: number, config: ConfigFn) {
  const netoMaxAnual = remuneracionNetaParaCoste(disponible, config);
  const extra = netoMaxAnual - yaPagado;
  return { netoMaxAnual, extra, porMes: mesesPendientes > 0 ? Math.max(0, extra) / mesesPendientes : 0 };
}

// --- El pago de una CA3 registrado como gasto -----------------------------------------------------
// Caso real (2026-12-02): el pago de la TVA de octubre (380 €) se registró como gasto 6351 con TVA
// deducible. Pagar la TVA no es un gasto (en el libro va 44551 contra 512) y además deducía su
// «TVA». Se detecta un gasto pagado a la DGFiP en una cuenta 63x/44x cuyo total coincide con lo
// declarado en una CA3 anterior; la corrección la confirma el usuario (AvisoPagoTvaComoGasto).

export type GastoPosiblePagoTva = {
  id: string;
  fecha: string | null;
  descripcion: string | null;
  proveedor: string | null;
  cuenta_contable: string | null;
  importe_base: number | null;
  importe_iva: number | null;
  adjunto_url?: string | null;
};
export type DeclaracionParaPago = { mes: string; declarado: boolean; datos: { linea: string; taxe?: number | null }[] | null };

const HACIENDA = /dgfip|finances publiques|imp[oô]ts?\b|tr[ée]sor public|sip\b|sie\b/i;

export function pagosTvaRegistradosComoGasto(gastos: GastoPosiblePagoTva[], declaraciones: DeclaracionParaPago[]) {
  const resultado: { gasto: GastoPosiblePagoTva; mesDeclarado: string; importe: number }[] = [];
  for (const g of gastos) {
    const cuenta = g.cuenta_contable ?? '';
    if (!cuenta.startsWith('63') && !cuenta.startsWith('44')) continue;
    if (!HACIENDA.test(`${g.proveedor ?? ''} ${g.descripcion ?? ''}`)) continue;
    if (/\bcfe\b|fonci[eè]re|cotisation fonci/i.test(g.descripcion ?? '')) continue;
    const total = Math.round(((g.importe_base ?? 0) + (g.importe_iva ?? 0)) * 100) / 100;
    if (total <= 0) continue;
    const coincide = declaraciones
      .filter((d) => d.declarado && (!g.fecha || d.mes < g.fecha.slice(0, 7)))
      .sort((a, b) => b.mes.localeCompare(a.mes))
      .find((d) => {
        const importe = importeCa3Declarada(d.datos);
        return importe != null && importe > 0 && Math.abs(importe - total) <= 0.5;
      });
    if (coincide) resultado.push({ gasto: g, mesDeclarado: coincide.mes, importe: total });
  }
  return resultado;
}
