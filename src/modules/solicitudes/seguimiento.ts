import { diasEntreIso } from '../../lib/fechas';

// Seguimiento de presupuestos enviados sin respuesta (pestaña «Seguimiento», 2026-12-10).
// Recordatorios a los 3 y a los 7 días del envío. El CRM nunca envía nada: solo propone redactar
// el borrador con la IA (generar-mensaje-ia) para copiarlo.

export type DiasRecordatorio = 3 | 7;

// Fecha de envío de un presupuesto: el evento `presupuesto_enviado` del embudo si existe (se
// registra al pasar a Pendiente), si no la fecha de emisión. Devuelve "YYYY-MM-DD".
export function fechaEnvioPresupuesto(eventoEnviadoEn: string | null | undefined, fechaEmision: string | null): string | null {
  if (eventoEnviadoEn) return eventoEnviadoEn.slice(0, 10);
  return fechaEmision;
}

// Qué recordatorio toca hoy. `recordatorioEnviadoIso` es la fecha ("YYYY-MM-DD") en que se marcó
// enviado el último recordatorio (mensaje_seguimiento_enviado_en), o null si no se ha mandado
// ninguno. A los 7 días toca el segundo aunque ya se mandara el de 3; si no se mandó ninguno y ya
// han pasado 7 días, se propone directamente el de 7.
export function recordatorioQueToca(
  envioIso: string | null,
  hoyIso: string,
  recordatorioEnviadoIso: string | null,
): DiasRecordatorio | null {
  if (!envioIso) return null;
  const dias = diasEntreIso(envioIso, hoyIso);
  const diasUltimo = recordatorioEnviadoIso ? diasEntreIso(envioIso, recordatorioEnviadoIso) : null;
  if (dias >= 7 && (diasUltimo === null || diasUltimo < 7)) return 7;
  if (dias >= 3 && diasUltimo === null) return 3;
  return null;
}
