// Estimaciones y avisos del calendario fiscal (2026-12-10). Sin imports a propósito: lo usan la Edge
// Function avisos-fiscales (Deno) y el frontend (src/modules/fiscalidad/calculos.ts lo reexporta), y lo
// cubre Vitest desde el repo. Una sola copia para que el email y la pantalla den la misma cifra.

export type MovimientoTva = {
  fecha: string;
  cuenta: string;
  debe: number;
  haber: number;
  documento_tipo?: string | null;
};

// TVA neta de cada mes desde el libro diario: TVA exigible (44571, ya al cobro, y la autoliquidada en
// 4452) menos la deducible (4456x). Es la misma base que la CA3 del asistente de IVA (TVA sur
// encaissements): con los datos reales cuadra al euro con las líneas 28 de septiembre (1.218 €) y
// octubre (380 €) de 2026. Se excluyen las operaciones diversas (documento_tipo 'operacion'), donde va
// la OD de liquidación de la TVA, que saldaría el mes a 0. No cuenta el crédito arrastrado del mes
// anterior (línea 22). Positivo = a pagar; negativo = crédito. Clave 'YYYY-MM'.
export function tvaNetaPorMes(asientos: MovimientoTva[]): Record<string, number> {
  const porMes: Record<string, number> = {};
  for (const a of asientos) {
    if (a.documento_tipo === 'operacion') continue;
    let importe = 0;
    if (a.cuenta.startsWith('44571') || a.cuenta.startsWith('4452')) importe = a.haber - a.debe;
    else if (a.cuenta.startsWith('4456')) importe = -(a.debe - a.haber);
    else continue;
    const mes = a.fecha.slice(0, 7);
    porMes[mes] = (porMes[mes] ?? 0) + importe;
  }
  for (const mes of Object.keys(porMes)) porMes[mes] = Math.round(porMes[mes] * 100) / 100;
  return porMes;
}

// Importe a pagar de una CA3 ya declarada, desde lo que guardó el asistente de IVA (línea 32, total a
// pagar, o la 28 si no está). Así una declaración presentada muestra su cifra real, no la estimación.
export function importeCa3Declarada(datos: { linea: string; taxe?: number | null }[] | null | undefined): number | null {
  if (!datos) return null;
  const linea = datos.find((l) => l.linea === '32') ?? datos.find((l) => l.linea === '28');
  return linea?.taxe ?? null;
}

// Mes declarado ('YYYY-MM') por una CA3 a partir de su fecha límite: siempre el mes anterior.
export function mesDeCa3(fechaLimite: string): string {
  const anio = Number(fechaLimite.slice(0, 4));
  const mes = Number(fechaLimite.slice(5, 7));
  return mes === 1 ? `${anio - 1}-12` : `${anio}-${String(mes - 1).padStart(2, '0')}`;
}

export type EcheanceAviso = {
  id: string;
  tipo: string;
  titulo: string;
  fecha_limite: string;
  completada: boolean | null;
  aviso_enviado_en: string | null;
};

function diasEntre(desdeIso: string, hastaIso: string): number {
  const d = Date.UTC(Number(desdeIso.slice(0, 4)), Number(desdeIso.slice(5, 7)) - 1, Number(desdeIso.slice(8, 10)));
  const h = Date.UTC(Number(hastaIso.slice(0, 4)), Number(hastaIso.slice(5, 7)) - 1, Number(hastaIso.slice(8, 10)));
  return Math.round((h - d) / 86_400_000);
}

// Échéances que hay que avisar hoy: no hechas, sin aviso enviado y que vencen en los próximos `dias`
// días (hoy incluido). Si el cron falla un día, al siguiente las sigue encontrando; una vez avisada
// (aviso_enviado_en) no se repite.
export function echeancesParaAvisar<T extends EcheanceAviso>(echeances: T[], hoyIso: string, dias = 7): (T & { diasRestantes: number })[] {
  return echeances
    .filter((e) => !e.completada && !e.aviso_enviado_en)
    .map((e) => ({ ...e, diasRestantes: diasEntre(hoyIso, e.fecha_limite) }))
    .filter((e) => e.diasRestantes >= 0 && e.diasRestantes <= dias)
    .sort((a, b) => a.fecha_limite.localeCompare(b.fecha_limite));
}
