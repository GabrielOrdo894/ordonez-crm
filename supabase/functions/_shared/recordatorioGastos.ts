// Recordatorio mensual de gastos para Santiago (2026-12-18, pedido por Gabriel): del último día del mes al
// día 8 del siguiente, cada vez más urgente, hasta que pulse «Ya lo he registrado». Lógica pura con test;
// la usa la Edge Function recordatorio-gastos-mes.

export type EtapaRecordatorioGastos = {
  periodo: string; // 'YYYY-MM' del mes cuyos gastos hay que registrar
  nivel: 1 | 2 | 3 | 4 | 5;
};

function ultimoDiaDelMes(anio: number, mes: number): number {
  return new Date(Date.UTC(anio, mes, 0)).getUTCDate();
}

function periodoDe(anio: number, mes: number): string {
  return `${anio}-${String(mes).padStart(2, '0')}`;
}

// Días de aviso: último día del mes (nivel 1, ese mismo mes) y días 3, 6, 7 y 8 del mes siguiente
// (niveles 2-5, sobre el mes anterior). El resto de días no toca nada.
export function etapaRecordatorioGastos(hoyIso: string): EtapaRecordatorioGastos | null {
  const [anio, mes, dia] = hoyIso.split('-').map(Number);
  if (dia === ultimoDiaDelMes(anio, mes)) return { periodo: periodoDe(anio, mes), nivel: 1 };
  const nivelPorDia: Record<number, 2 | 3 | 4 | 5> = { 3: 2, 6: 3, 7: 4, 8: 5 };
  const nivel = nivelPorDia[dia];
  if (!nivel) return null;
  const anterior = mes === 1 ? periodoDe(anio - 1, 12) : periodoDe(anio, mes - 1);
  return { periodo: anterior, nivel };
}

const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];

export function nombreMes(periodo: string): string {
  return MESES[Number(periodo.split('-')[1]) - 1];
}

// Fecha límite: el día 8 del mes siguiente al periodo.
export function fechaLimite(periodo: string): string {
  const [anio, mes] = periodo.split('-').map(Number);
  const siguiente = mes === 12 ? periodoDe(anio + 1, 1) : periodoDe(anio, mes + 1);
  return `${siguiente}-08`;
}

export function textosRecordatorio(etapa: EtapaRecordatorioGastos): { asunto: string; titular: string; color: string } {
  const mes = nombreMes(etapa.periodo);
  switch (etapa.nivel) {
    case 1:
      return { asunto: `Hoy se acaba ${mes}: toca registrar los gastos del mes`, titular: `Hoy se acaba ${mes}. Cuando puedas, registra los gastos del mes en el CRM. Tienes hasta el día 8.`, color: '#1a5c38' };
    case 2:
      return { asunto: `Recordatorio: gastos de ${mes} (quedan 5 días)`, titular: `Quedan 5 días para registrar los gastos de ${mes}. La fecha límite es el día 8.`, color: '#1a5c38' };
    case 3:
      return { asunto: `Urgente: gastos de ${mes}, quedan 2 días`, titular: `Urgente: quedan solo 2 días para registrar los gastos de ${mes}.`, color: '#b45309' };
    case 4:
      return { asunto: `Muy urgente: mañana es el último día para los gastos de ${mes}`, titular: `Muy urgente: mañana, día 8, es el último día para registrar los gastos de ${mes}.`, color: '#b91c1c' };
    case 5:
      return { asunto: `HOY es la fecha límite: gastos de ${mes}`, titular: `HOY es el último día para registrar los gastos de ${mes}. Hazlo hoy sin falta.`, color: '#b91c1c' };
  }
}
