import { useMemo } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ChevronRight } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { Table } from '../../components/ui/Table';
import { BulkActionsBar } from '../../components/ui/BulkActionsBar';
import { BotonExportar } from '../../components/ui/BotonExportar';
import { useSeleccionMultiple } from '../../hooks/useSeleccionMultiple';
import { useAuth } from '../../hooks/useAuth';
import { useToast } from '../../hooks/useToast';
import { useConfirmar } from '../../hooks/useConfirm';
import { fechaVisitaCorta, hoyLocalIso } from '../../lib/fechas';
import { formatearPrecio } from '../finanzas/lineas';
import { CabeceraContable } from './CabeceraContable';
import '../../styles/animaciones-contabilidad-ajustes-clientes.css';

// Comisión del 10 % sobre cada cobro de cliente, IVA incluido: 5 % Gabriel + 5 % Santiago
// (petición de Gabriel, 2026-11-12). Cuentan todos los cobros (acomptes y facturas, Francia y
// España). Registro interno, sin efecto contable: una fila en comisiones_cobros = la comisión de
// ese cobro ya se ha recibido; sin fila = pendiente de recibir. Las filas con la misma fecha
// recibida_en forman una «liquidación» (diseño elegido por Gabriel el 2026-12-11, propuesta 1).
const PORCENTAJE_COMISION = 0.1;

type PagoComision = {
  id: string;
  fecha: string;
  monto: number;
  facturas: { numero: string | null; cliente_nombre: string | null };
};

type FilaComision = {
  id: string;
  fecha: string;
  numero: string;
  cliente: string;
  cobrado: number;
  comision: number;
  recibidaEn: string | null;
  marcadaPor: string | null;
};

type Liquidacion = { fecha: string; marcadaPor: string; filas: FilaComision[]; comision: number };

const fechaLarga = (iso: string) =>
  new Date(`${iso}T12:00:00`).toLocaleDateString('es', { day: 'numeric', month: 'long', year: 'numeric' });

export default function ComisionesPage() {
  const queryClient = useQueryClient();
  const toast = useToast();
  const confirmar = useConfirmar();
  const { user } = useAuth();
  const nombreUsuarioActual = (user?.user_metadata?.nombre as string) || user?.email || 'Sistema';
  const { seleccion, toggleFila, toggleTodas, limpiar } = useSeleccionMultiple();

  const { data: pagos, isLoading } = useQuery({
    queryKey: ['pagos_factura', 'comisiones'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('pagos_factura')
        .select('id, fecha, monto, facturas!inner(numero, cliente_nombre, eliminado_en)')
        .is('anulado_en', null)
        .is('facturas.eliminado_en', null);
      if (error) throw error;
      // PostgREST devuelve un único objeto en el embed (FK many-to-one), TS lo infiere como array.
      return data as unknown as PagoComision[];
    },
  });

  const { data: recibidas } = useQuery({
    queryKey: ['comisiones_cobros'],
    queryFn: async () => {
      const { data, error } = await supabase.from('comisiones_cobros').select('pago_id, recibida_en, marcada_por');
      if (error) throw error;
      return data as { pago_id: string; recibida_en: string; marcada_por: string | null }[];
    },
  });

  const filas = useMemo<FilaComision[]>(() => {
    const porPago = new Map((recibidas ?? []).map((r) => [r.pago_id, r]));
    return [...(pagos ?? [])]
      .sort((a, b) => b.fecha.localeCompare(a.fecha))
      .map((p) => ({
        id: p.id,
        fecha: p.fecha,
        numero: p.facturas.numero ?? '',
        cliente: p.facturas.cliente_nombre ?? '',
        cobrado: Number(p.monto),
        comision: Number(p.monto) * PORCENTAJE_COMISION,
        recibidaEn: porPago.get(p.id)?.recibida_en ?? null,
        marcadaPor: porPago.get(p.id)?.marcada_por ?? null,
      }));
  }, [pagos, recibidas]);

  const pendientes = useMemo(() => filas.filter((f) => !f.recibidaEn), [filas]);
  const totalPendiente = pendientes.reduce((s, f) => s + f.comision, 0);
  const cobradoPendiente = pendientes.reduce((s, f) => s + f.cobrado, 0);
  const desde = pendientes.length ? pendientes[pendientes.length - 1].fecha : null;

  const liquidaciones = useMemo<Liquidacion[]>(() => {
    const grupos = new Map<string, FilaComision[]>();
    filas.forEach((f) => f.recibidaEn && grupos.set(f.recibidaEn, [...(grupos.get(f.recibidaEn) ?? []), f]));
    return [...grupos.entries()]
      .sort(([a], [b]) => b.localeCompare(a))
      .map(([fecha, l]) => ({
        fecha,
        marcadaPor: l[0].marcadaPor ?? '',
        filas: l,
        comision: l.reduce((s, f) => s + f.comision, 0),
      }));
  }, [filas]);

  const marcarMutation = useMutation({
    mutationFn: async ({ ids, recibida }: { ids: string[]; recibida: boolean }) => {
      if (recibida) {
        const { error } = await supabase.from('comisiones_cobros').upsert(
          ids.map((pago_id) => ({ pago_id, recibida_en: hoyLocalIso(), marcada_por: nombreUsuarioActual })),
          { onConflict: 'pago_id', ignoreDuplicates: true },
        );
        if (error) throw error;
      } else {
        const { error } = await supabase.from('comisiones_cobros').delete().in('pago_id', ids);
        if (error) throw error;
      }
    },
    onSuccess: (_data, { ids, recibida }) => {
      queryClient.invalidateQueries({ queryKey: ['comisiones_cobros'] });
      toast.success(
        recibida ? `${ids.length} comisión(es) marcada(s) como recibida(s)` : `${ids.length} comisión(es) de vuelta a pendiente`,
      );
      limpiar();
    },
    onError: (error) => toast.error(error.message),
  });

  const idsSeleccionados = pendientes.filter((f) => seleccion.has(f.id)).map((f) => f.id);

  const columnas = [
    { key: 'fecha', label: 'Cobro', render: (f: FilaComision) => fechaVisitaCorta(f.fecha), sortValue: (f: FilaComision) => f.fecha },
    {
      key: 'cliente',
      label: 'Cliente y factura',
      render: (f: FilaComision) => (
        <span>
          <span className="font-medium text-gray-900">{f.cliente}</span>{' '}
          <span className="text-xs text-gray-400">{f.numero}</span>
        </span>
      ),
    },
    { key: 'cobrado', label: 'Cobrado', render: (f: FilaComision) => formatearPrecio(f.cobrado), sortValue: (f: FilaComision) => f.cobrado },
    {
      key: 'comision',
      label: 'Comisión 10 %',
      render: (f: FilaComision) => <span className="font-semibold">{formatearPrecio(f.comision)}</span>,
      sortValue: (f: FilaComision) => f.comision,
    },
    { key: 'cadaUno', label: 'Cada uno', render: (f: FilaComision) => <span className="text-gray-500">{formatearPrecio(f.comision / 2)}</span> },
  ];

  // Cuerpo de la pantalla tal cual (Gabriel prefiere la actual, 12/12); solo gana la cabecera común.
  return (
    <div>
      <CabeceraContable
        titulo="Comisiones"
        descripcion="10 % de cada cobro con IVA: 5 % Gabriel y 5 % Santiago. Registro interno, sin efecto contable."
      />
      <div className="flex items-center justify-between gap-2 mb-4 flex-wrap">
        <p className="text-sm text-gray-500">
          10 % de cada cobro de cliente, IVA incluido: 5 % para Gabriel y 5 % para Santiago. Registro interno, sin
          asientos ni gastos.
        </p>
        <BotonExportar
          nombreArchivo="comisiones.csv"
          filas={filas}
          columnas={[
            { key: 'fecha', label: 'Fecha de cobro' },
            { key: 'numero', label: 'Factura' },
            { key: 'cliente', label: 'Cliente' },
            { key: 'cobrado', label: 'Cobrado con IVA', valor: (f) => f.cobrado.toFixed(2) },
            { key: 'comision', label: 'Comisión 10 %', valor: (f) => f.comision.toFixed(2) },
            { key: 'cadaUno', label: 'Cada uno 5 %', valor: (f) => (f.comision / 2).toFixed(2) },
            { key: 'recibidaEn', label: 'Liquidada el', valor: (f) => f.recibidaEn ?? '' },
          ]}
        />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)] gap-4 items-start mb-4">
        <section className="bg-surface border border-gray-200 rounded-sm p-5">
          <p className="text-xs uppercase tracking-wide text-gray-500">Próxima liquidación</p>
          <p className="text-3xl font-semibold text-gray-900 mt-1.5 tabular-nums">{formatearPrecio(totalPendiente)}</p>
          <p className="text-sm text-gray-500 mt-0.5">
            {pendientes.length === 0
              ? 'Todo liquidado'
              : `${pendientes.length} cobro${pendientes.length === 1 ? '' : 's'}${desde ? ` desde el ${fechaVisitaCorta(desde)}` : ''} · ${formatearPrecio(cobradoPendiente)} cobrados`}
          </p>
          <div className="grid grid-cols-2 gap-3 my-4">
            {['Gabriel', 'Santiago'].map((p) => (
              <div key={p} className="bg-brand-light rounded-sm px-3 py-2">
                <p className="text-xs text-gray-500">{p}</p>
                <p className="font-semibold text-gray-900 tabular-nums">{formatearPrecio(totalPendiente / 2)}</p>
              </div>
            ))}
          </div>
          <button
            onClick={() => marcarMutation.mutate({ ids: pendientes.map((f) => f.id), recibida: true })}
            disabled={pendientes.length === 0 || marcarMutation.isPending}
            className="bg-brand text-white px-3 py-1.5 rounded-sm text-sm disabled:opacity-50"
          >
            Marcar como liquidada hoy
          </button>
        </section>

        <div>
          <BulkActionsBar
            count={idsSeleccionados.length}
            onCancelar={limpiar}
            acciones={[
              {
                label: 'Liquidar solo estos',
                onClick: () => marcarMutation.mutate({ ids: idsSeleccionados, recibida: true }),
                disabled: marcarMutation.isPending,
              },
            ]}
          />
          <div className="bg-surface border border-gray-200 rounded-sm overflow-hidden">
            <Table
              loading={isLoading}
              data={pendientes}
              emptyMessage="No hay comisiones pendientes de recibir"
              seleccion={seleccion}
              onToggleFila={toggleFila}
              onToggleTodas={toggleTodas}
              columns={columnas}
            />
          </div>
        </div>
      </div>

      <section className="bg-surface border border-gray-200 rounded-sm overflow-hidden">
        <p className="text-xs uppercase tracking-wide text-gray-500 px-4 py-3">Liquidaciones hechas</p>
        {liquidaciones.length === 0 && <p className="text-sm text-gray-400 px-4 pb-4">Todavía no hay liquidaciones.</p>}
        {liquidaciones.map((l) => (
          <details key={l.fecha} className="group border-t border-gray-100">
            <summary className="list-none cursor-pointer grid grid-cols-[minmax(0,1fr)_auto_auto_16px] gap-4 items-center px-4 py-3 hover:bg-gray-50 [&::-webkit-details-marker]:hidden">
              <span>
                <span className="font-semibold text-gray-900">{fechaLarga(l.fecha)}</span>
                {l.marcadaPor && <span className="text-xs text-gray-400"> · {l.marcadaPor}</span>}
              </span>
              <span className="text-sm text-gray-500">
                {l.filas.length} cobro{l.filas.length === 1 ? '' : 's'}
              </span>
              <span className="text-sm font-semibold text-gray-900 tabular-nums text-right">
                {formatearPrecio(l.comision)}
                <span className="block text-xs font-normal text-gray-400">{formatearPrecio(l.comision / 2)} cada uno</span>
              </span>
              <ChevronRight size={14} className="text-gray-400 transition-transform group-open:rotate-90" />
            </summary>
            <div className="anim-panel">
              <Table data={l.filas} columns={columnas} />
              <div className="px-4 py-2.5 flex justify-end">
              <button
                onClick={async () => {
                  if (!(await confirmar(`¿Deshacer la liquidación del ${fechaLarga(l.fecha)}? Sus ${l.filas.length} cobros vuelven a pendiente.`)))
                    return;
                  marcarMutation.mutate({ ids: l.filas.map((f) => f.id), recibida: false });
                }}
                disabled={marcarMutation.isPending}
                className="bg-white border border-gray-200 text-gray-700 px-3 py-1.5 rounded-sm text-xs hover:bg-brand-light"
              >
                Deshacer esta liquidación
              </button>
              </div>
            </div>
          </details>
        ))}
      </section>
    </div>
  );
}
