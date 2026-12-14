import { useMemo, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Check, Clock, Lock } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { useToast } from '../../hooks/useToast';
import { Button } from '../../components/ui/Button';
import { InfoTooltip } from '../../components/ui/InfoTooltip';
import { Modal } from '../../components/ui/Modal';
import { limitesEjercicio, fechaLimiteCa3 } from '../fiscalidad/calculos';
import { useFiscalConfig } from '../fiscalidad/useFiscalConfig';
import { formatearPrecio, formatearPrecioEntero } from '../finanzas/lineas';
import { hoyLocalIso, sumarDiasIso } from '../../lib/fechas';
import { etiquetaCuenta, registrarOperacionDiversa, type LineaOperacion } from '../../lib/asientosContables';
import { cargarMovimientosTvaMes, conceptoLiquidacionTva, construirLiquidacionTva, liquidacionTvaRegistrada } from '../../lib/liquidacionTva';
import { mesADeclarar, mesISODe, useCa3Mes, type EstadoMes } from './useCa3Mes';
import { Ca3PasoRevisar } from './Ca3PasoRevisar';
import { Ca3PasoDeclarar } from './Ca3PasoDeclarar';
import { Ca3PasoPagar } from './Ca3PasoPagar';

// La sociedad empezó a operar como tal en julio de 2026 — no hay TVA que declarar antes.
const INICIO_SOCIEDAD_MES = limitesEjercicio(2026).inicio.slice(0, 7);

const MESES = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];
const PASOS = ['Revisar', 'Declarar', 'Pagar y cerrar'] as const;

function fechaCorta(fecha: string | null) {
  return fecha ? new Date(`${fecha}T00:00:00`).toLocaleDateString('es', { day: '2-digit', month: 'short' }) : '—';
}

// Asistente de la CA3 en 3 pasos (2026-12-14; antes una sola pantalla con el formulario entero):
// (1) Revisar cobros, gastos y avisos; (2) Declarar casilla a casilla con «Copiar» y el desglose de
// cada importe; (3) Pagar y cerrar (fecha límite de fiscal_config, pago 44551 → 512 y bloqueo
// contable). El cálculo es el de siempre (calculoCa3.ts, sacado tal cual de este fichero).
export default function AsistenteIvaPage() {
  const toast = useToast();
  const queryClient = useQueryClient();
  const hoy = useMemo(() => new Date(), []);
  const mesActualISO = mesISODe(hoy.getFullYear(), hoy.getMonth() + 1);
  const [seleccion, setSeleccion] = useState(() => mesADeclarar(hoy));
  const [creditoManual, setCreditoManual] = useState<number | null>(null);
  const [paso, setPaso] = useState(0);
  const { anio, mes } = seleccion;
  const ca3 = useCa3Mes(anio, mes, creditoManual);
  const { mesISO, inicioMes, finMes, declaraciones, estado: estadoMesActivo } = ca3;
  const { config } = useFiscalConfig();
  const diaLimite = config('tva_deadline_dia', 21);

  const elegirMes = (a: number, m: number) => {
    setSeleccion({ anio: a, mes: m });
    setCreditoManual(null);
    setPaso(0);
  };

  const marcarDeclaradaMutation = useMutation({
    mutationFn: async (declarado: boolean) => {
      // Desmarcar un mes con otros posteriores declarados dejaba esos meses editables para siempre.
      if (!declarado && declaraciones?.some((d) => d.declarado && d.mes > mesISO)) {
        throw new Error('Desmarca antes los meses posteriores que ya están declarados.');
      }
      // Guarda también la ligne 27 (crédit à reporter) de este mes, para que el siguiente la cargue sola.
      const ligne27 = ca3.datos.credito.find((f) => f.linea === '27')?.taxe ?? 0;
      const { error } = await supabase.from('declaraciones_iva').upsert({
        mes: mesISO,
        declarado,
        fecha_declaracion: declarado ? hoyLocalIso() : null,
        credito_reportado: ligne27,
        datos: declarado ? ca3.filas.map((f) => ({ linea: f.linea, base: f.base, taxe: f.taxe })) : null,
      });
      if (error) throw error;
      // Mes declarado = periodo cerrado (auditoría 2026-10-01). Al desmarcar, el bloqueo vuelve al mes anterior.
      const { data: cfg, error: errorConfig } = await supabase.from('empresa_config').select('fecha_bloqueo_contable').eq('id', 1).single();
      if (errorConfig) throw errorConfig;
      const actual = cfg.fecha_bloqueo_contable as string | null;
      const finMesAnterior = sumarDiasIso(inicioMes, -1);
      const nuevo = declarado ? (actual && actual > finMes ? actual : finMes) : actual && actual >= inicioMes ? finMesAnterior : actual;
      if (nuevo !== actual) {
        const { error: errorBloqueo } = await supabase.from('empresa_config').update({ fecha_bloqueo_contable: nuevo }).eq('id', 1);
        if (errorBloqueo) throw errorBloqueo;
      }
      return nuevo;
    },
    onSuccess: (bloqueo, declarado) => {
      queryClient.invalidateQueries({ queryKey: ['declaraciones_iva'] });
      queryClient.invalidateQueries({ queryKey: ['empresa_config'] });
      setCreditoManual(null);
      toast.success(
        declarado ? `Declaración marcada como enviada. Periodo contable cerrado hasta el ${bloqueo ? fechaCorta(bloqueo) : '—'}.` : 'Declaración desmarcada',
      );
    },
    onError: (error) => toast.error(error.message),
  });

  // Al declarar se propone el asiento de liquidación con los importes de esta CA3; el usuario lo
  // confirma (o declara sin él). Nunca se registra en silencio.
  const [propuesta, setPropuesta] = useState<{ lineas: LineaOperacion[]; redondeo: number } | null>(null);
  const [preparandoLiquidacion, setPreparandoLiquidacion] = useState(false);
  const [registrandoLiquidacion, setRegistrandoLiquidacion] = useState(false);

  const pulsarDeclarar = async () => {
    if (estadoMesActivo === 'declarado') {
      marcarDeclaradaMutation.mutate(false);
      return;
    }
    setPreparandoLiquidacion(true);
    try {
      if (await liquidacionTvaRegistrada(mesISO)) {
        marcarDeclaradaMutation.mutate(true);
        return;
      }
      const linea = (filas: { linea: string; taxe?: number }[], l: string) => filas.find((f) => f.linea === l)?.taxe ?? 0;
      setPropuesta(
        construirLiquidacionTva(await cargarMovimientosTvaMes(inicioMes, finMes), {
          linea22: linea(ca3.datos.tvaDeductible, '22'),
          linea27: linea(ca3.datos.credito, '27'),
          linea28: linea(ca3.datos.pagar, '28'),
        }),
      );
    } catch (error) {
      toast.error((error as Error).message);
    } finally {
      setPreparandoLiquidacion(false);
    }
  };

  const registrarLiquidacionYDeclarar = async () => {
    if (!propuesta) return;
    setRegistrandoLiquidacion(true);
    try {
      await registrarOperacionDiversa(propuesta.lineas, conceptoLiquidacionTva(mesISO), hoyLocalIso());
      queryClient.invalidateQueries({ queryKey: ['asientos_contables'] });
      setPropuesta(null);
      marcarDeclaradaMutation.mutate(true);
    } catch (error) {
      toast.error(`No se ha registrado la liquidación: ${(error as Error).message}`);
    } finally {
      setRegistrandoLiquidacion(false);
    }
  };

  const mesesTarjetas = useMemo(
    () =>
      Array.from({ length: 12 }, (_, i) => {
        const d = new Date(hoy.getFullYear(), hoy.getMonth() - i, 1);
        return { anio: d.getFullYear(), mes: d.getMonth() + 1, mesISO: mesISODe(d.getFullYear(), d.getMonth() + 1) };
      })
        .filter((m) => m.mesISO >= INICIO_SOCIEDAD_MES)
        .map((m) => {
          const declaracion = declaraciones?.find((d) => d.mes === m.mesISO);
          const estado: EstadoMes = m.mesISO >= mesActualISO ? 'en_curso' : declaracion?.declarado ? 'declarado' : 'disponible';
          return { ...m, estado, limite: fechaLimiteCa3(m.anio, m.mes, diaLimite) };
        }),
    [declaraciones, mesActualISO, hoy, diaLimite],
  );

  const ocupado = marcarDeclaradaMutation.isPending || preparandoLiquidacion;
  const nombreMes = `${MESES[mes - 1].toLowerCase()} ${anio}`;

  return (
    <div>
      <div className="flex gap-2 overflow-x-auto fisc-sin-barra pb-1 mb-4" role="list" aria-label="Meses">
        {mesesTarjetas.map((m) => {
          const activa = m.mesISO === mesISO;
          return (
            <button
              key={m.mesISO}
              type="button"
              role="listitem"
              aria-current={activa}
              onClick={() => elegirMes(m.anio, m.mes)}
              className={`shrink-0 text-left border rounded-sm px-3 py-2 min-w-[130px] min-h-[44px] transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand ${
                activa ? 'border-brand bg-brand-light' : 'border-gray-200 bg-surface hover:border-brand'
              }`}
            >
              <span className="block text-sm font-semibold text-gray-900">
                {MESES[m.mes - 1]} {m.anio}
              </span>
              {m.estado === 'en_curso' && (
                <span className="flex items-center gap-1 text-[11px] text-amber-700 font-medium mt-0.5">
                  <Clock size={11} /> En curso
                </span>
              )}
              {m.estado === 'disponible' && (
                <span className="flex items-center gap-1 text-[11px] text-[rgb(var(--fisc-rojo,180_35_24))] font-medium mt-0.5">
                  <Lock size={11} /> Por declarar · {fechaCorta(m.limite)}
                </span>
              )}
              {m.estado === 'declarado' && (
                <span className="flex items-center gap-1 text-[11px] text-brand font-medium mt-0.5">
                  <Check size={11} /> Declarada
                </span>
              )}
            </button>
          );
        })}
      </div>

      <div className="mb-3">
        <h2 className="text-[17px] sm:text-[22px] font-medium text-gray-900 flex items-center gap-1.5">
          CA3 de {nombreMes}: ¿cuánta TVA hay que pagar?
          <InfoTooltip>
            Régimen de encaissement: las ventas cuentan por fecha de COBRO, no de emisión. Los importes van en euros enteros, como los pide el formulario (redondeo al
            euro más próximo; 0,50 sube). El desglose de cada casilla conserva los céntimos.
          </InfoTooltip>
        </h2>
        <div className="text-[30px] sm:text-[44px] font-bold leading-none tracking-tight text-gray-900 mt-1.5">
          {ca3.cargando ? '…' : ca3.creditoAReportar > 0 ? `${formatearPrecioEntero(ca3.creditoAReportar)} a favor` : formatearPrecioEntero(ca3.aPagar)}
        </div>
        <p className="text-sm text-gray-600 mt-2">
          {estadoMesActivo === 'declarado'
            ? `Declarada${ca3.declaracionMes?.fecha_declaracion ? ` el ${fechaCorta(ca3.declaracionMes.fecha_declaracion)}` : ''} · periodo bloqueado hasta el ${fechaCorta(finMes)}`
            : estadoMesActivo === 'en_curso'
              ? 'Mes en curso: se declara a partir del día 1'
              : `Antes del ${new Date(`${ca3.fechaLimite}T00:00:00`).toLocaleDateString('es', { day: '2-digit', month: '2-digit', year: 'numeric' })}`}
        </p>
      </div>

      <div className="grid grid-cols-3 gap-1.5 sm:gap-2 mb-3" role="tablist" aria-label="Pasos de la CA3">
        {PASOS.map((t, i) => (
          <button
            key={t}
            type="button"
            role="tab"
            aria-selected={i === paso}
            aria-current={i === paso ? 'step' : undefined}
            onClick={() => setPaso(i)}
            className={`text-left border rounded-sm px-2.5 py-2 min-h-[44px] transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand ${
              i === paso ? 'border-brand bg-brand-light' : 'border-gray-200 bg-surface hover:border-brand'
            } ${i < paso ? 'text-brand' : 'text-gray-900'}`}
          >
            <small className="block text-[11px] text-gray-600">Paso {i + 1}</small>
            <span className="text-sm font-medium">{t}</span>
          </button>
        ))}
      </div>

      <div key={`${mesISO}-${paso}`} className="bg-surface border border-gray-200 rounded-sm p-4 sm:p-5 fisc-sube" role="tabpanel" aria-label={PASOS[paso]}>
        {ca3.cargando ? (
          <div className="h-64 bg-gray-50 rounded-sm animate-pulse" />
        ) : ca3.errorCarga ? (
          <div className="bg-red-50 border border-red-200 rounded-sm p-4 text-sm text-red-700">
            No se han podido cargar los cobros o los gastos de este mes, así que la declaración no se muestra. Recarga la página antes de declarar.
          </div>
        ) : paso === 0 ? (
          <Ca3PasoRevisar ca3={ca3} onCredito={setCreditoManual} />
        ) : paso === 1 ? (
          <Ca3PasoDeclarar filas={ca3.filas} mesISO={mesISO} />
        ) : (
          <Ca3PasoPagar ca3={ca3} onDeclarar={pulsarDeclarar} ocupado={ocupado} />
        )}
        <div className="flex gap-2 mt-5">
          {paso > 0 && (
            <Button variant="secondary" onClick={() => setPaso(paso - 1)}>
              Anterior
            </Button>
          )}
          {paso < PASOS.length - 1 && <Button onClick={() => setPaso(paso + 1)}>Siguiente: {PASOS[paso + 1].toLowerCase()}</Button>}
        </div>
      </div>

      <Modal
        open={propuesta !== null}
        onClose={() => setPropuesta(null)}
        title={`Asiento de liquidación — ${MESES[mes - 1]} ${anio}`}
        footer={
          <>
            <Button variant="secondary" onClick={() => setPropuesta(null)} disabled={registrandoLiquidacion}>
              Cancelar
            </Button>
            <Button
              variant="secondary"
              onClick={() => {
                setPropuesta(null);
                marcarDeclaradaMutation.mutate(true);
              }}
              disabled={registrandoLiquidacion}
            >
              Declarar sin asiento
            </Button>
            <Button onClick={registrarLiquidacionYDeclarar} disabled={registrandoLiquidacion || (propuesta?.lineas.length ?? 0) < 2}>
              {registrandoLiquidacion ? 'Registrando...' : 'Registrar asiento y declarar'}
            </Button>
          </>
        }
      >
        {propuesta && (
          <div className="space-y-3 text-sm">
            <p className="text-gray-600">
              Operación diversa con fecha de hoy, «{conceptoLiquidacionTva(mesISO)}». Las cuentas de TVA se saldan por su importe en el libro de este mes; la TVA a pagar
              (44551) y el crédito (44567) van con los importes de la CA3 en euros enteros. La diferencia de redondeo va a 658 o 758.
            </p>
            <table className="w-full border-collapse text-sm">
              <thead>
                <tr className="text-xs text-gray-400">
                  <th className="text-left py-1 font-medium">Cuenta</th>
                  <th className="text-right py-1 font-medium w-28">Debe</th>
                  <th className="text-right py-1 font-medium w-28">Haber</th>
                </tr>
              </thead>
              <tbody>
                {propuesta.lineas.map((l, i) => (
                  <tr key={i} className="border-t border-gray-100">
                    <td className="py-1.5 text-gray-700">{etiquetaCuenta(l.cuenta)}</td>
                    <td className="py-1.5 text-right">{l.debe > 0 ? formatearPrecio(l.debe) : '—'}</td>
                    <td className="py-1.5 text-right">{l.haber > 0 ? formatearPrecio(l.haber) : '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {Math.abs(propuesta.redondeo) > 2 && (
              <p className="text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded-sm px-2 py-1">
                La diferencia entre el libro y la CA3 es de {formatearPrecio(propuesta.redondeo)}: es demasiado para ser redondeo. Revisa el libro de este mes antes de
                registrar el asiento.
              </p>
            )}
          </div>
        )}
      </Modal>
    </div>
  );
}
