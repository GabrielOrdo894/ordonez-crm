import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { supabase } from '../../lib/supabase';
import { isoLocal } from '../../lib/fechas';
import { euroEntero } from '../finanzas/iva';
import { fechaLimiteCa3 } from '../fiscalidad/calculos';
import { useFiscalConfig } from '../fiscalidad/useFiscalConfig';
import { calcularCa3, filasCa3, type FacturaFr, type GastoFr, type PagoFr } from './calculoCa3';

export type LineaDeclarada = { linea: string; base?: number; taxe?: number };
export type Declaracion = {
  mes: string;
  declarado: boolean;
  fecha_declaracion: string | null;
  credito_reportado: number | null;
  // Copia de la CA3 al marcarla como declarada — para avisar si después cambia.
  datos: LineaDeclarada[] | null;
};
export type EstadoMes = 'en_curso' | 'disponible' | 'declarado';

// Primer mes de actividad de la EURL: antes no hay declaración anterior que echar en falta.
export const PRIMER_MES_EURL = '2026-07';

export function mesISODe(anio: number, mes: number) {
  return `${anio}-${String(mes).padStart(2, '0')}`;
}

export function mesAnteriorISO(mesISO: string): string {
  const [a, m] = mesISO.split('-').map(Number);
  const d = new Date(a, m - 2, 1);
  return mesISODe(d.getFullYear(), d.getMonth() + 1);
}

// Misma queryKey, select y filtro en todas las pantallas que leen declaraciones_iva (useCalendarioFiscal).
export function useDeclaracionesIva() {
  return useQuery({
    queryKey: ['declaraciones_iva'],
    queryFn: async () => {
      const { data, error } = await supabase.from('declaraciones_iva').select('*');
      if (error) throw error;
      return data as Declaracion[];
    },
  });
}

// La CA3 de un mes: lecturas (cobros, rectificativas, gastos), estado, crédito arrastrado y cálculo.
// Sacado de AsistenteIvaPage.tsx (2026-12-14) sin cambiar consultas ni reglas, para que el asistente
// en 3 pasos y las cabeceras de Fiscalidad lean las mismas cifras.
// `creditoManual`: la línea 22 tecleada a mano; null = la que toca (la guardada al declarar este mes o
// la 27 del mes anterior si está declarado).
export function useCa3Mes(anio: number, mes: number, creditoManual: number | null = null) {
  const hoy = new Date();
  const mesActualISO = mesISODe(hoy.getFullYear(), hoy.getMonth() + 1);
  const mesISO = mesISODe(anio, mes);
  const inicioMes = `${mesISO}-01`;
  // Hora local: con toISOString() el último día del mes pasaba a UTC y se quedaba fuera de TODAS las
  // declaraciones (septiembre acababa el 29) — auditoría 2026-09-29.
  const finMes = isoLocal(new Date(anio, mes, 0));
  const { config } = useFiscalConfig();
  const fechaLimite = fechaLimiteCa3(anio, mes, config('tva_deadline_dia', 21));

  const { data: declaraciones } = useDeclaracionesIva();

  // El crédit reporté (ligne 22) se carga solo desde la ligne 27 guardada del mes ANTERIOR (bug real
  // corregido 2026-08-11). Un mes ya declarado conserva la línea 22 con la que se declaró, y solo se
  // arrastra el crédito de un mes anterior realmente declarado (auditoría fiscal 2026-10-09).
  const declaracionMes = declaraciones?.find((d) => d.mes === mesISO);
  const creditoDerivado = useMemo(() => {
    const guardada = declaracionMes?.declarado ? declaracionMes.datos?.find((l) => l.linea === '22')?.taxe : undefined;
    if (guardada != null) return guardada;
    const anterior = declaraciones?.find((d) => d.mes === mesAnteriorISO(mesISO));
    return anterior?.declarado ? (anterior.credito_reportado ?? 0) : 0;
  }, [declaraciones, declaracionMes, mesISO]);
  const creditoAnterior = creditoManual ?? creditoDerivado;
  const anteriorSinDeclarar = mesISO > PRIMER_MES_EURL && !declaraciones?.find((d) => d.mes === mesAnteriorISO(mesISO))?.declarado;

  // `>=` (no `===`) para que un mes futuro también caiga en "en_curso" y no se pueda declarar.
  const estado: EstadoMes = mesISO >= mesActualISO ? 'en_curso' : declaracionMes?.declarado ? 'declarado' : 'disponible';

  // TVA collectée al COBRO (pagos_factura), no a la emisión (confirmado por Gabriel 2026-09-08). Las
  // rectificativas no se "cobran": se reconocen en el mes de emisión (consulta aparte).
  const { data: pagos, isLoading: cargandoPagos, isError: errorPagos } = useQuery({
    queryKey: ['pagos_factura', 'iva-fr', mesISO],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('pagos_factura')
        .select('fecha, monto, facturas!inner(id, numero, cliente_nombre, tipo_iva)')
        .is('anulado_en', null)
        .eq('facturas.pais', 'Francia')
        .eq('facturas.estructura_anterior', false)
        .is('facturas.eliminado_en', null)
        .neq('facturas.tipo', 'rectificativa')
        .gte('fecha', inicioMes)
        .lte('fecha', finMes);
      if (error) throw error;
      // El embed factura_id→facturas llega como objeto aunque el helper de TS lo tipe como array.
      return data as unknown as PagoFr[];
    },
  });

  const { data: rectificativas, isLoading: cargandoRectificativas, isError: errorRectificativas } = useQuery({
    queryKey: ['facturas', 'iva-fr-rectificativas', mesISO],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('facturas')
        .select('id, numero, cliente_nombre, fecha_factura, tipo_iva, lineas, fraccion_tva_exigible')
        .is('eliminado_en', null)
        .eq('pais', 'Francia')
        .eq('estructura_anterior', false)
        .eq('tipo', 'rectificativa')
        .gte('fecha_factura', inicioMes)
        .lte('fecha_factura', finMes);
      if (error) throw error;
      return data as FacturaFr[];
    },
  });

  const { data: gastos, isLoading: cargandoGastos, isError: errorGastos } = useQuery({
    queryKey: ['gastos', 'iva-fr', mesISO],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('gastos')
        .select('id, descripcion, proveedor, num_factura_proveedor, fecha, tipo_iva, cuenta_contable, importe_base, importe_iva')
        .eq('pais', 'Francia')
        // Un gasto pendiente de revisar todavía no está contabilizado: no deduce IVA hasta que se paga.
        .eq('estado_gasto', 'pagado')
        .gte('fecha', inicioMes)
        .lte('fecha', finMes);
      if (error) throw error;
      return data as GastoFr[];
    },
  });

  const datos = useMemo(
    () => calcularCa3({ pagos, rectificativas, gastos, creditoAnterior }),
    [pagos, rectificativas, gastos, creditoAnterior],
  );
  const filas = useMemo(() => filasCa3(datos), [datos]);
  const linea = (l: string) => filas.find((f) => f.linea === l)?.taxe ?? 0;

  const cargando = cargandoPagos || cargandoRectificativas || cargandoGastos;
  // Si falla una de las tres lecturas, la declaración saldría a ceros: no se muestra ni se deja marcar.
  const errorCarga = errorPagos || errorRectificativas || errorGastos;

  // Un mes ya declarado puede cambiar si luego se registra un cobro o un gasto con fecha de ese mes: se
  // avisa de qué líneas difieren (se regulariza en la línea 21 o 15 de una declaración posterior).
  const lineasCambiadas = useMemo(() => {
    const declaradas = declaracionMes?.declarado ? declaracionMes.datos : null;
    if (!declaradas) return [];
    const distinto = (a?: number, b?: number) => euroEntero(a ?? 0) !== euroEntero(b ?? 0);
    return filas
      .filter((f) => {
        const antes = declaradas.find((d) => d.linea === f.linea);
        return distinto(antes?.base, f.base) || distinto(antes?.taxe, f.taxe);
      })
      .map((f) => f.linea);
  }, [declaracionMes, filas]);

  return {
    mesISO,
    inicioMes,
    finMes,
    fechaLimite,
    declaraciones,
    declaracionMes,
    estado,
    creditoAnterior,
    creditoDerivado,
    anteriorSinDeclarar,
    pagos: pagos ?? [],
    rectificativas: rectificativas ?? [],
    gastos: gastos ?? [],
    datos,
    filas,
    aPagar: linea('28'),
    creditoAReportar: linea('27'),
    cargando,
    errorCarga,
    lineasCambiadas,
  };
}

// Último mes cerrado (el que toca declarar ahora): el anterior al actual.
export function mesADeclarar(hoy: Date = new Date()) {
  const d = new Date(hoy.getFullYear(), hoy.getMonth() - 1, 1);
  return { anio: d.getFullYear(), mes: d.getMonth() + 1 };
}
