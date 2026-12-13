import { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { CheckCircle2, Circle } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { useToast } from '../../hooks/useToast';
import { useAuth } from '../../hooks/useAuth';
import { Table } from '../../components/ui/Table';
import { Select } from '../../components/ui/Select';
import { Button } from '../../components/ui/Button';
import { ImporteInput } from '../../components/ui/ImporteInput';
import { hoyLocalIso } from '../../lib/fechas';
import {
  finDeMes,
  mesesEntre,
  saldoCuentaA,
  saldoExtractoDelMes,
  type SaldoBanco,
} from '../../lib/cierreMensual';
import { limitesEjercicio } from '../fiscalidad/calculos';
import { formatearPrecio } from '../finanzas/lineas';
import { useAsientosContables } from './useAsientosContables';
import { CabeceraContable } from './CabeceraContable';

const PRIMER_MES = limitesEjercicio(2026).inicio.slice(0, 7);
const MESES = [
  'enero',
  'febrero',
  'marzo',
  'abril',
  'mayo',
  'junio',
  'julio',
  'agosto',
  'septiembre',
  'octubre',
  'noviembre',
  'diciembre',
];

function nombreMes(mesISO: string) {
  const [a, m] = mesISO.split('-').map(Number);
  return `${MESES[m - 1]} ${a}`;
}

function Comprobacion({ ok, texto, to }: { ok: boolean; texto: string; to: string }) {
  return (
    <Link to={to} className="inline-flex items-center gap-1 hover:underline" title={texto}>
      {ok ? (
        <CheckCircle2 size={14} className="text-brand shrink-0" />
      ) : (
        <Circle size={14} className="text-amber-500 shrink-0" />
      )}
      <span className={ok ? 'text-gray-500' : 'text-gray-900'}>{texto}</span>
    </Link>
  );
}

type FilaMes = {
  id: string;
  mes: string;
  extracto: SaldoBanco | null;
  libro: number;
  diferencia: number | null;
  movimientosPendientes: number;
  gastosPendientes: number;
  ca3Declarada: boolean;
  bloqueado: boolean;
};

// Cierre mensual guiado y arqueo del banco (petición de Gabriel 2026-12-10): solo lee el estado de cada
// mes y enlaza a la pantalla donde se resuelve. El único dato que se escribe aquí es el saldo del
// extracto tecleado a mano (cuando no llega por OFX).
export default function CierreMensualPage() {
  const toast = useToast();
  const queryClient = useQueryClient();
  const { user } = useAuth();
  const hoy = hoyLocalIso();
  const meses = useMemo(() => mesesEntre(PRIMER_MES, hoy.slice(0, 7)), [hoy]);
  const [mesManual, setMesManual] = useState(meses[1] ?? meses[0]);
  const [saldoManual, setSaldoManual] = useState(0);

  const { data: asientos, isLoading: cargandoAsientos } = useAsientosContables();

  const { data: saldos } = useQuery({
    queryKey: ['saldos_banco'],
    queryFn: async () => {
      const { data, error } = await supabase.from('saldos_banco').select('fecha, saldo, origen');
      if (error) throw error;
      return (data ?? []).map((s) => ({ ...s, saldo: Number(s.saldo) })) as SaldoBanco[];
    },
  });

  const { data: pendientes } = useQuery({
    queryKey: ['movimientos_banco', 'cierre-mensual'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('movimientos_banco')
        .select('fecha')
        .eq('estado', 'Pendiente');
      if (error) throw error;
      return (data ?? []) as { fecha: string }[];
    },
  });

  const { data: gastosPendientes } = useQuery({
    queryKey: ['gastos', 'cierre-mensual'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('gastos')
        .select('fecha')
        .eq('estado_gasto', 'pendiente');
      if (error) throw error;
      return (data ?? []) as { fecha: string | null }[];
    },
  });

  // Mismo select que AsistenteIvaPage (comparten la queryKey).
  const { data: declaraciones } = useQuery({
    queryKey: ['declaraciones_iva'],
    queryFn: async () => {
      const { data, error } = await supabase.from('declaraciones_iva').select('*');
      if (error) throw error;
      return data as { mes: string; declarado: boolean }[];
    },
  });

  const { data: bloqueo } = useQuery({
    queryKey: ['empresa_config', 'fecha_bloqueo_contable'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('empresa_config')
        .select('fecha_bloqueo_contable')
        .eq('id', 1)
        .single();
      if (error) throw error;
      return (data.fecha_bloqueo_contable as string | null) ?? null;
    },
  });

  const guardarSaldo = useMutation({
    mutationFn: async () => {
      const { error } = await supabase
        .from('saldos_banco')
        .upsert(
          {
            fecha: finDeMes(mesManual),
            saldo: saldoManual,
            origen: 'manual',
            creado_por: (user?.user_metadata?.nombre as string) || user?.email || null,
          },
          { onConflict: 'fecha,origen' },
        );
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['saldos_banco'] });
      toast.success(`Saldo del extracto guardado a ${finDeMes(mesManual)}`);
    },
    onError: (error) => toast.error(error.message),
  });

  const filas = useMemo<FilaMes[]>(
    () =>
      meses.map((mes) => {
        const inicio = `${mes}-01`;
        const fin = finDeMes(mes);
        const enMes = (f: string | null) => !!f && f >= inicio && f <= fin;
        const extracto = saldoExtractoDelMes(saldos ?? [], inicio, fin);
        // Libro a la misma fecha que el extracto (si no hay extracto, a fin de mes).
        const libro = saldoCuentaA(asientos ?? [], '512', extracto?.fecha ?? fin);
        return {
          id: mes,
          mes,
          extracto,
          libro,
          diferencia: extracto ? Math.round((extracto.saldo - libro) * 100) / 100 : null,
          movimientosPendientes: (pendientes ?? []).filter((m) => enMes(m.fecha)).length,
          gastosPendientes: (gastosPendientes ?? []).filter((g) => enMes(g.fecha)).length,
          ca3Declarada: !!declaraciones?.find((d) => d.mes === mes)?.declarado,
          bloqueado: !!bloqueo && bloqueo >= fin,
        };
      }),
    [meses, saldos, asientos, pendientes, gastosPendientes, declaraciones, bloqueo],
  );

  return (
    <div>
      <CabeceraContable
        titulo="Cierre mensual"
        descripcion="Arqueo del extracto frente a la 512 del libro y lo que falta para dar cada mes por cerrado."
        ayuda={
          <>
            Lo que tiene que estar hecho para dar un mes por cerrado: el banco conciliado sin
            movimientos pendientes, los gastos pendientes completados, la CA3 declarada y el periodo
            bloqueado. El arqueo compara el saldo del extracto del banco con el de la cuenta 512 del
            libro a la misma fecha. Cada comprobación enlaza a la pantalla donde se resuelve.
          </>
        }
      />

      <div className="bg-surface border border-gray-200 rounded-sm p-3 mb-4 flex items-end gap-2 flex-wrap">
        <Select
          label="Saldo del extracto a fin de"
          options={meses.map((m) => ({ value: m, label: nombreMes(m) }))}
          value={mesManual}
          onChange={(e) => setMesManual(e.target.value)}
          className="w-48"
        />
        <div className="w-44">
          <ImporteInput label="Saldo (€)" value={saldoManual} onChange={setSaldoManual} />
        </div>
        <Button size="sm" onClick={() => guardarSaldo.mutate()} disabled={guardarSaldo.isPending}>
          {guardarSaldo.isPending ? 'Guardando...' : 'Guardar saldo'}
        </Button>
        <p className="text-xs text-gray-400 basis-full">
          Al importar un OFX el saldo se guarda solo. Tecléalo aquí si el banco no lo da en el
          fichero.
        </p>
      </div>

      <div className="bg-surface border border-gray-200 rounded-sm overflow-hidden">
        <Table
          cabecera="suave"
          loading={cargandoAsientos}
          data={filas}
          emptyMessage="Sin meses"
          columns={[
            {
              key: 'mes',
              label: 'Mes',
              render: (f) => <span className="capitalize">{nombreMes(f.mes)}</span>,
            },
            {
              key: 'extracto',
              label: 'Extracto',
              render: (f) =>
                f.extracto ? (
                  <span>
                    {formatearPrecio(f.extracto.saldo)}
                    <span className="text-xs text-gray-400">
                      {' '}
                      · {f.extracto.fecha.slice(8)}/{f.extracto.fecha.slice(5, 7)}
                    </span>
                  </span>
                ) : (
                  <span className="text-gray-400">—</span>
                ),
            },
            { key: 'libro', label: '512 en el libro', render: (f) => formatearPrecio(f.libro) },
            {
              key: 'diferencia',
              label: 'Diferencia',
              render: (f) =>
                f.diferencia == null ? (
                  <span className="text-gray-400">sin extracto</span>
                ) : (
                  <span
                    className={
                      Math.abs(f.diferencia) < 0.005
                        ? 'text-brand font-medium'
                        : 'text-red-700 font-medium'
                    }
                  >
                    {formatearPrecio(f.diferencia)}
                  </span>
                ),
            },
            {
              key: 'banco',
              label: 'Banco conciliado',
              render: (f) => (
                <Comprobacion
                  ok={f.movimientosPendientes === 0}
                  texto={
                    f.movimientosPendientes === 0 ? 'Sí' : `${f.movimientosPendientes} pendiente(s)`
                  }
                  to="/contabilidad/banco"
                />
              ),
            },
            {
              key: 'gastos',
              label: 'Gastos',
              render: (f) => (
                <Comprobacion
                  ok={f.gastosPendientes === 0}
                  texto={
                    f.gastosPendientes === 0 ? 'Completos' : `${f.gastosPendientes} pendiente(s)`
                  }
                  to="/contabilidad/gastos"
                />
              ),
            },
            {
              key: 'ca3',
              label: 'CA3',
              render: (f) => (
                <Comprobacion
                  ok={f.ca3Declarada}
                  texto={f.ca3Declarada ? 'Declarada' : 'Sin declarar'}
                  to="/fiscalidad/tva"
                />
              ),
            },
            {
              key: 'bloqueo',
              label: 'Periodo',
              render: (f) => (
                <Comprobacion
                  ok={f.bloqueado}
                  texto={f.bloqueado ? 'Bloqueado' : 'Abierto'}
                  to="/fiscalidad/tva"
                />
              ),
            },
          ]}
        />
      </div>
    </div>
  );
}
