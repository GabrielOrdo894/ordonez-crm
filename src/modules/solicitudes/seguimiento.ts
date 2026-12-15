import { diasEntreIso } from '../../lib/fechas';

// Seguimiento de presupuestos enviados sin respuesta (pestaña «Seguimiento», 2026-12-10).
// Recordatorios a los 3, 10 y 25 días del envío (máximo 3 toques; antes 3 y 7, cambiado el
// 2026-12-15). El CRM nunca envía nada: cada mañana el VPS deja un borrador de plantilla
// (preparar_seguimiento_presupuestos) y también se puede redactar con la IA para copiarlo.
// Misma lógica que la función SQL: si cambias los días, cambia los dos sitios.

export const DIAS_RECORDATORIO = [3, 10, 25] as const;
export type DiasRecordatorio = (typeof DIAS_RECORDATORIO)[number];

function etapa(dias: number): number {
  return DIAS_RECORDATORIO.filter((d) => dias >= d).length;
}

// Fecha de envío de un presupuesto: la más reciente entre el evento `presupuesto_enviado` del embudo
// (se registra al pasar a Pendiente) y la fecha de emisión (una versión nueva se reemite). "YYYY-MM-DD".
export function fechaEnvioPresupuesto(eventoEnviadoEn: string | null | undefined, fechaEmision: string | null): string | null {
  const evento = eventoEnviadoEn ? eventoEnviadoEn.slice(0, 10) : null;
  if (evento && fechaEmision) return evento > fechaEmision ? evento : fechaEmision;
  return evento ?? fechaEmision;
}

// El cliente ha respondido DESPUÉS del envío (una respuesta anterior, p. ej. a la solicitud, no cuenta).
export function respondioTrasEnvio(respuestaIso: string | null | undefined, envioIso: string | null): boolean {
  if (!respuestaIso) return false;
  if (!envioIso) return true;
  return respuestaIso.slice(0, 10) >= envioIso;
}

// Qué recordatorio toca hoy. `recordatorioEnviadoIso` es la fecha ("YYYY-MM-DD") en que se marcó
// enviado el último recordatorio (mensaje_seguimiento_enviado_en), o null si no se ha mandado
// ninguno. Toca el de la etapa actual (3, 10 o 25 días) si el último enviado era de una etapa
// anterior; si no se mandó ninguno y ya han pasado 10 días, se propone directamente el de 10.
export function recordatorioQueToca(
  envioIso: string | null,
  hoyIso: string,
  recordatorioEnviadoIso: string | null,
): DiasRecordatorio | null {
  if (!envioIso) return null;
  const actual = etapa(diasEntreIso(envioIso, hoyIso));
  const ultimo = recordatorioEnviadoIso && recordatorioEnviadoIso >= envioIso ? Math.max(1, etapa(diasEntreIso(envioIso, recordatorioEnviadoIso))) : 0;
  if (actual === 0 || actual <= ultimo) return null;
  return DIAS_RECORDATORIO[actual - 1];
}
