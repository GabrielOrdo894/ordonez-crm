import { supabase } from './supabase';
import { limitesEjercicio } from '../modules/fiscalidad/calculos';
import { cargarTodosLosAsientos } from '../modules/contabilidad/useAsientosContables';

// Asientos de apertura (à-nouveaux) del ejercicio siguiente — pendiente L10 de la auditoría fiscal
// 2026-10-09: el FEC de 2027 en adelante tiene que empezar con los saldos de apertura.
//
// Se guardan en su propia tabla (asientos_apertura), no en asientos_contables: todo el CRM (libro
// mayor, bilan, liasse, CA3, arqueo) calcula los saldos de balance acumulando el libro desde el
// origen, así que un asiento de apertura dentro del libro los contaría dos veces. Son la foto de
// esos mismos saldos al cierre y solo los usa el FEC del ejercicio siguiente (diario AN).

export type LineaApertura = { cuenta: string; debe: number; haber: number };

function esCuentaDeGestion(cuenta: string) {
  return cuenta.startsWith('6') || cuenta.startsWith('7');
}

// Saldos de cierre de las cuentas de balance (clases 1 a 5) a `ejercicio.fin`, acumulados desde el
// origen. El resultado de los ejercicios anteriores (sus clases 6 y 7, que el libro no cierra) va al
// report à nouveau (110 beneficio / 119 pérdida), como en el Libro mayor. El del propio ejercicio va a
// 120/129 mientras no esté afectado; ya aprobado, a 110/119 (la dotación a la reserva legal es una OD
// 110 → 106 fechada en el ejercicio siguiente, así que entra después de la apertura).
export function construirAsientosApertura(
  asientos: { fecha: string; cuenta: string; debe: number; haber: number }[],
  ejercicio: { inicio: string; fin: string },
  resultadoAfectado: boolean,
): LineaApertura[] {
  const saldos = new Map<string, number>(); // en céntimos, debe − haber
  const sumar = (cuenta: string, centimos: number) =>
    saldos.set(cuenta, (saldos.get(cuenta) ?? 0) + centimos);
  let anteriores = 0;
  let delEjercicio = 0;
  for (const a of asientos) {
    if (a.fecha > ejercicio.fin) continue;
    const neto = Math.round(Number(a.debe) * 100) - Math.round(Number(a.haber) * 100);
    if (!esCuentaDeGestion(a.cuenta)) sumar(a.cuenta, neto);
    else if (a.fecha < ejercicio.inicio) anteriores += neto;
    else delEjercicio += neto;
  }
  // Saldo deudor de resultados = pérdida.
  if (anteriores !== 0) sumar(anteriores < 0 ? '110' : '119', anteriores);
  if (delEjercicio !== 0) {
    const cuenta = resultadoAfectado
      ? delEjercicio < 0
        ? '110'
        : '119'
      : delEjercicio < 0
        ? '120'
        : '129';
    sumar(cuenta, delEjercicio);
  }
  return Array.from(saldos.entries())
    .filter(([, c]) => c !== 0)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([cuenta, c]) => ({ cuenta, debe: c > 0 ? c / 100 : 0, haber: c < 0 ? -c / 100 : 0 }));
}

export function aperturaCuadra(lineas: LineaApertura[]): boolean {
  return lineas.reduce((s, l) => s + Math.round(l.debe * 100) - Math.round(l.haber * 100), 0) === 0;
}

export async function aperturaExistente(ejercicioNuevo: number) {
  const { data, error } = await supabase
    .from('asientos_apertura')
    .select('id, ejercicio, fecha, cuenta, debe, haber, concepto, created_at')
    .eq('ejercicio', ejercicioNuevo)
    .order('cuenta');
  if (error) throw error;
  return (data ?? []).map((a) => ({ ...a, debe: Number(a.debe), haber: Number(a.haber) }));
}

// Genera la apertura del ejercicio anio + 1. Idempotente: si ya existe no inserta nada, y la
// restricción unique (ejercicio, cuenta) impide un duplicado aunque se pulse dos veces a la vez.
// Exige el ejercicio cerrado (bloqueo contable hasta su 31/12): con el periodo abierto los saldos
// todavía pueden cambiar y la apertura, inalterable, quedaría desfasada.
export async function abrirEjercicioSiguiente(
  anio: number,
): Promise<{ creado: boolean; lineas: LineaApertura[] }> {
  const ejercicio = limitesEjercicio(anio);
  const siguiente = limitesEjercicio(anio + 1);
  const previa = await aperturaExistente(anio + 1);
  if (previa.length > 0) return { creado: false, lineas: previa };

  const { data: config, error: errorConfig } = await supabase
    .from('empresa_config')
    .select('fecha_bloqueo_contable')
    .eq('id', 1)
    .single();
  if (errorConfig) throw errorConfig;
  if (!config.fecha_bloqueo_contable || config.fecha_bloqueo_contable < ejercicio.fin) {
    throw new Error(
      `El ejercicio ${anio} no está cerrado (bloqueo contable hasta el 31/12/${anio}). Ciérralo antes de abrir el siguiente.`,
    );
  }
  const { data: decisiones, error: errorDecision } = await supabase
    .from('decisiones_societarias')
    .select('id')
    .eq('tipo', 'aprobacion_cuentas')
    .eq('anio_ejercicio', anio);
  if (errorDecision) throw errorDecision;

  const lineas = construirAsientosApertura(
    await cargarTodosLosAsientos(),
    ejercicio,
    (decisiones ?? []).length > 0,
  );
  if (lineas.length === 0)
    throw new Error(`El libro no tiene saldos al cierre de ${anio}: no hay nada que abrir.`);
  if (!aperturaCuadra(lineas))
    throw new Error(
      `El libro no cuadra al cierre de ${anio}: revisa el Libro diario antes de abrir el ejercicio.`,
    );

  const concepto = `A-nouveaux — ouverture de l'exercice ${anio + 1}`;
  const { error } = await supabase
    .from('asientos_apertura')
    .insert(lineas.map((l) => ({ ...l, ejercicio: anio + 1, fecha: siguiente.inicio, concepto })));
  if (error) throw error;
  return { creado: true, lineas };
}
