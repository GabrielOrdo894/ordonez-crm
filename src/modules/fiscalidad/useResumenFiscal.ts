import { useAsientosContables } from '../contabilidad/useAsientosContables';
import { mesADeclarar, mesISODe, useCa3Mes } from '../contabilidad/useCa3Mes';
import { useEstadoFiscalidad } from './estadoFiscalidad';
import { useEjercicioFiscal, useDeficitAnterior } from './useEjercicioFiscal';
import { saldoNetoCuentas, useComptaFrancia } from './useComptaFrancia';
import { useEcheances } from './useEcheances';
import { usePagosTvaComoGasto } from './usePagosTvaComoGasto';
import { calcularIRGerante, calcularIS, calcularTNS, fechaLimiteCa3, imputacionMaximaDeficit, tvaNetaPorMes } from './calculos';
import { gastosCasa, maximoSueldoSinPerdidas, mesesConSueldo, planSueldo, urssafDeSueldoMensual } from './resumenFiscal';

export type PagoPendiente = { clave: string; concepto: string; importe: number; cuando: string; estimado?: boolean };

// Todas las cifras de las cabeceras (KPI y gráficos) de Fiscalidad, desde los hooks de siempre: libro
// diario (ventas 7, gastos 6 sin el gérant, 455, 512), gerant_config, fiscal_config, la CA3 del asistente
// y el calendario fiscal. El sueldo que se prueba (estado compartido) recalcula URSSAF, resultado, IS y
// renta en todas las pestañas a la vez.
export function useResumenFiscal() {
  const { estado } = useEstadoFiscalidad();
  const hoy = new Date();
  const anio = hoy.getFullYear();
  const ef = useEjercicioFiscal(anio);
  const { config, gerantConfig, ejercicio } = ef;
  const { bilanActivo, asientosBalance } = useComptaFrancia(anio);
  const { data: asientos } = useAsientosContables();
  const deficitAnterior = useDeficitAnterior(anio);
  const { echeances } = useEcheances();

  const { casos: pagosTvaComoGasto } = usePagosTvaComoGasto();
  const anterior = mesADeclarar(hoy);
  const ca3 = useCa3Mes(anterior.anio, anterior.mes);

  const mensualConfigurado = (gerantConfig?.remuneracion_anual ?? 0) / 12;
  const sueldoMes = estado.sueldoMes ?? mensualConfigurado;
  const desde = gerantConfig?.remuneracion_desde ?? null;
  const meses = mesesConSueldo(ejercicio, desde);
  const plan = planSueldo(meses, ef.remuneracionRegistrada, mensualConfigurado, sueldoMes);
  const netoAnio = plan.reduce((s, m) => s + m.neto, 0);
  const sueldoPagado = plan.filter((m) => m.pagado).reduce((s, m) => s + m.neto, 0);
  const mesesPendientes = plan.filter((m) => !m.pagado).length;
  const sueldoPendiente = netoAnio - sueldoPagado;
  // URSSAF del año sobre lo que de verdad cobra el gérant en el ejercicio (con sus mínimos), la misma
  // base que la pestaña de la renta (TabDeclaracionRenta).
  const tnsAnio = calcularTNS(netoAnio, config);
  const urssafAnio = tnsAnio.total;
  const urssafPagada = ef.cotisacionesRegistradas;
  const urssafMes = urssafDeSueldoMensual(sueldoMes, config);

  const casa = gastosCasa(
    {
      metodo: estado.casaMetodo,
      locauxMes: gerantConfig?.indemnite_locaux_mensual ?? 0,
      telefonoMes: gerantConfig?.reembolso_telefono_mensual ?? 0,
      m2Empresa: estado.m2Empresa,
      m2Casa: estado.m2Casa,
      taxeAnual: estado.taxeAnual,
      luzMes: estado.luzMes,
      internetMes: estado.internetMes,
      pctInternet: estado.pctInternet,
    },
    meses.length,
  );

  const ventasLibro = ef.ingresosHT;
  const ventas = ventasLibro + estado.ventasPrevistas;
  // Gastos del libro (clase 6) sin rémunération, cotisations ni IS (useResultadoEjercicio).
  // Un pago de CA3 registrado como gasto (sin corregir aún) no cuenta: pagar la TVA no es un gasto.
  const pagoTvaExcluido = pagosTvaComoGasto
    .filter((c) => (c.gasto.fecha ?? '') >= ejercicio.inicio && (c.gasto.fecha ?? '') <= ejercicio.fin)
    .reduce((s, c) => s + (c.gasto.importe_base ?? 0), 0);
  const gastos = ventasLibro - ef.beneficioBruto - pagoTvaExcluido;
  const disponible = ventas - gastos - casa.total;
  const resultado = disponible - netoAnio - urssafAnio;
  const deficitImputado = Math.min(deficitAnterior, imputacionMaximaDeficit(resultado));
  const is = calcularIS(resultado - deficitImputado, ejercicio.meses, config);
  const maximo = maximoSueldoSinPerdidas(disponible, sueldoPagado, mesesPendientes, config);

  const banco = bilanActivo.tresoreria;
  const km455 = Math.max(0, -saldoNetoCuentas(asientosBalance, ['455']));
  const anticipos4191 = Math.max(0, -saldoNetoCuentas(asientosBalance, ['4191']));

  const mesActualISO = mesISODe(anio, hoy.getMonth() + 1);
  const tvaMesActual = Math.max(0, tvaNetaPorMes(asientos ?? [])[mesActualISO] ?? 0);
  const fechaTvaMesActual = fechaLimiteCa3(anio, hoy.getMonth() + 1, config('tva_deadline_dia', 21));
  const echeanceCa3 = echeances.find((e) => e.tipo === 'CA3' && e.fecha_limite === ca3.fechaLimite);
  const ca3Pendiente = !echeanceCa3?.completada;
  const soldeIs = echeances.find((e) => e.tipo === 'SOLDE_IS' && e.titulo.endsWith(`ejercicio ${anio}`));
  const declaracionIr = echeances.find((e) => e.tipo === 'DECLARACION_IR_GERANT' && e.titulo.endsWith(`ingresos ${anio}`));

  const apartar: PagoPendiente[] = [];
  if (ca3Pendiente && ca3.aPagar > 0)
    apartar.push({ clave: 'ca3', concepto: `TVA de ${nombreMesMinuscula(ca3.mesISO)} (CA3)`, importe: ca3.aPagar, cuando: ca3.fechaLimite });
  if (tvaMesActual > 0)
    apartar.push({ clave: 'tva-actual', concepto: `TVA de ${nombreMesMinuscula(mesActualISO)}, de momento`, importe: tvaMesActual, cuando: fechaTvaMesActual, estimado: true });
  if (sueldoPendiente > 0)
    apartar.push({ clave: 'sueldo', concepto: `Sueldo pendiente (${plan.filter((m) => !m.pagado).map((m) => m.etiqueta.toLowerCase()).join(', ')})`, importe: sueldoPendiente, cuando: 'cuando se pague' });
  if (urssafAnio - urssafPagada > 0)
    apartar.push({ clave: 'urssaf', concepto: `URSSAF del gérant ${anio} (cotisations TNS)`, importe: urssafAnio - urssafPagada, cuando: 'según el avis de la URSSAF', estimado: true });
  if (km455 > 0) apartar.push({ clave: 'km', concepto: 'Kilometraje debido al gérant (cuenta 455)', importe: km455, cuando: 'cuando se pague' });
  if (casa.total > 0)
    apartar.push({ clave: 'casa', concepto: `Gastos de casa ${plan[0]?.etiqueta.slice(0, 3).toLowerCase() ?? ''}–${plan[plan.length - 1]?.etiqueta.slice(0, 3).toLowerCase() ?? ''}`, importe: casa.total, cuando: 'según la convention', estimado: estado.casaMetodo === 'm2' });
  if (is.total > 0) apartar.push({ clave: 'is', concepto: `IS ${anio}`, importe: is.total, cuando: soldeIs?.fecha_limite ?? `${anio + 1}-05-15`, estimado: true });
  const totalApartar = apartar.reduce((s, a) => s + a.importe, 0);

  const pareja = estado.parejaAnual ?? gerantConfig?.ingresos_conyuge_anual ?? 0;
  const casado = gerantConfig?.casado ?? true;
  const hijos = gerantConfig?.hijos_a_cargo ?? 0;
  const rentaDe = (neto: number, hijosN: number, parejaN: number) => {
    const t = calcularTNS(neto, config);
    return calcularIRGerante(neto, parejaN, casado, hijosN, config, t.csgNoDeducible);
  };
  const renta = rentaDe(netoAnio, hijos, pareja);

  return {
    anio,
    ejercicio,
    config,
    gerantConfig,
    mensualConfigurado,
    sueldoMes,
    plan,
    netoAnio,
    sueldoPagado,
    sueldoPendiente,
    mesesPendientes,
    tnsAnio,
    urssafAnio,
    urssafPagada,
    urssafMes,
    casa,
    ventasLibro,
    ventas,
    gastos,
    pagoTvaExcluido,
    disponible,
    resultado,
    deficitImputado,
    deficitAnterior,
    is,
    maximo,
    banco,
    km455,
    anticipos4191,
    ca3,
    ca3Pendiente,
    tvaMesActual,
    fechaTvaMesActual,
    soldeIs,
    declaracionIr,
    apartar,
    totalApartar,
    pareja,
    casado,
    hijos,
    renta,
    rentaDe,
    echeances,
    // Lo que calcula useEjercicioFiscal (rémunération configurada prorrateada): lo usa TabIS.
    ejercicioCrm: ef,
    cargando: ef.cargando || ca3.cargando,
  };
}

function nombreMesMinuscula(mesISO: string) {
  return ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'][
    Number(mesISO.slice(5, 7)) - 1
  ];
}

export type ResumenFiscal = ReturnType<typeof useResumenFiscal>;
