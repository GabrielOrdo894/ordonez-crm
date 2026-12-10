import { useEffect, useMemo, useRef } from 'react';
import { useQuery } from '@tanstack/react-query';
import { supabase } from '../../lib/supabase';
import { useAsientosContables } from '../contabilidad/useAsientosContables';
import { useFiscalConfig } from './useFiscalConfig';
import { useGerantConfig } from './useGerantConfig';
import { useEcheances } from './useEcheances';
import { useEjercicioFiscal } from './useEjercicioFiscal';
import { calcularTNS, generarEcheances, importeCa3Declarada, limitesEjercicio, tvaNetaPorMes, type DatosEstimacion } from './calculos';
import type { EcheanceFiscal } from './types';

const PRIMER_EJERCICIO = 2026;

type DeclaracionIva = { mes: string; declarado: boolean; datos: { linea: string; taxe?: number | null }[] | null };

// Un año está generado si ya tiene sus CA3 (por título, no por fecha: la CA3 de diciembre y el solde
// caen el año siguiente — auditoría fiscal 2026-10-09).
export function calendarioGenerado(echeances: EcheanceFiscal[], anio: number) {
  return echeances.some((e) => e.tipo === 'CA3' && e.titulo.endsWith(` ${anio}`));
}

// Calendario fiscal con importes estimados (2026-12-10). Reúne los datos de la estimación (TVA del libro
// y de lo ya declarado, IS del ejercicio anterior y del actual, cotisations) y los pasa a
// generarEcheances, la única fórmula: la pantalla, la generación y el email usan las mismas cifras.
export function useCalendarioFiscal() {
  const anioActual = new Date().getFullYear();
  const { configDe, cargando: cargandoConfig } = useFiscalConfig();
  const { gerantConfig } = useGerantConfig();
  const { data: asientos, isLoading: cargandoAsientos } = useAsientosContables();
  const { echeances, cargando: cargandoEcheances, generar, generando, actualizarImportes, actualizando, marcarCompletada } = useEcheances();
  const anterior = useEjercicioFiscal(anioActual - 1);
  const actual = useEjercicioFiscal(anioActual);
  // Misma queryKey, select y filtro que AsistenteIvaPage (regla de Tanstack Query de CLAUDE.md).
  const { data: declaraciones, isLoading: cargandoDeclaraciones } = useQuery({
    queryKey: ['declaraciones_iva'],
    queryFn: async () => {
      const { data, error } = await supabase.from('declaraciones_iva').select('*');
      if (error) throw error;
      return data as DeclaracionIva[];
    },
  });

  const tvaPorMes = useMemo(() => {
    const porMes = tvaNetaPorMes(asientos ?? []);
    // Lo ya declarado en el asistente de IVA manda sobre la estimación del libro.
    for (const d of declaraciones ?? []) {
      const importe = d.declarado ? importeCa3Declarada(d.datos) : null;
      if (importe != null) porMes[d.mes] = importe;
    }
    return porMes;
  }, [asientos, declaraciones]);

  const remuneracionAnual = gerantConfig?.remuneracion_anual ?? 0;
  const isAnterior = anioActual - 1 >= PRIMER_EJERCICIO ? anterior.is.total : null;
  const isActual = actual.is.total;

  const datosPara = (anio: number): DatosEstimacion => {
    const config = configDe(anio);
    const base: DatosEstimacion = { tvaPorMes, cotisacionesAnuales: anio > PRIMER_EJERCICIO ? calcularTNS(remuneracionAnual, config).total : null };
    if (anio === anioActual + 1) return { ...base, isReferencia: isActual, mesesReferencia: limitesEjercicio(anioActual).meses };
    if (anio === anioActual) return { ...base, isReferencia: isAnterior, mesesReferencia: limitesEjercicio(anioActual - 1).meses, isEjercicio: isActual };
    if (anio === anioActual - 1) return { ...base, isEjercicio: isAnterior };
    return base;
  };
  const nuevasDe = (anio: number) => generarEcheances(anio, configDe(anio), datosPara(anio));

  // Importe estimado de cada échéance guardada, recalculado con los datos de hoy (clave tipo+fecha).
  const estimaciones = new Map<string, number | null>();
  for (const anio of [anioActual - 1, anioActual, anioActual + 1]) {
    if (anio < PRIMER_EJERCICIO) continue;
    for (const n of nuevasDe(anio)) estimaciones.set(`${n.tipo}|${n.fecha_limite}`, n.importe_estimado);
  }
  const importeDe = (e: EcheanceFiscal) => {
    const vivo = estimaciones.get(`${e.tipo}|${e.fecha_limite}`);
    return vivo ?? e.importe_estimado;
  };

  const cargando =
    cargandoConfig || cargandoAsientos || cargandoEcheances || cargandoDeclaraciones || anterior.cargando || actual.cargando;
  return { echeances, cargando, generar, generando, actualizarImportes, actualizando, marcarCompletada, nuevasDe, importeDe, estimaciones, anioActual };
}

// Se monta en FiscalidadPage: al abrir Fiscalidad genera el calendario del año en curso si falta y, desde
// el 1 de diciembre, también el del siguiente; y guarda los importes estimados de las échéances pendientes
// para que el email de avisos-fiscales los lleve. Una vez por montaje: si algo falla, avisa y no reintenta
// en bucle. Idempotente también en la base de datos (restricción única tipo + fecha_limite).
export function useCalendarioFiscalAutomatico() {
  const { echeances, cargando, generar, actualizarImportes, nuevasDe, estimaciones, anioActual } = useCalendarioFiscal();
  const hecho = useRef(false);

  useEffect(() => {
    if (cargando || hecho.current) return;
    hecho.current = true;
    const anios = [anioActual];
    if (new Date().getMonth() === 11) anios.push(anioActual + 1);
    const faltan = anios.filter((a) => !calendarioGenerado(echeances, a));
    if (faltan.length > 0) generar(faltan.flatMap((a) => nuevasDe(a)), true);

    const cambios = echeances
      .filter((e) => !e.completada)
      .map((e) => ({ id: e.id, nuevo: estimaciones.get(`${e.tipo}|${e.fecha_limite}`), viejo: e.importe_estimado }))
      .filter((c): c is { id: string; nuevo: number; viejo: number | null } => c.nuevo != null && (c.viejo == null || Math.abs(c.nuevo - Number(c.viejo)) >= 0.01))
      .map((c) => ({ id: c.id, importe_estimado: c.nuevo }));
    if (cambios.length > 0) actualizarImportes(cambios);
    // Solo cuando terminan de cargar los datos (una vez); el resto de dependencias cambian en cada render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cargando]);
}
