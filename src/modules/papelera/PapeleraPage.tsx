import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { RotateCcw, Trash2 } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { avisoDocumentosActivosDeVisita } from '../../lib/avisoVisita';
import { eliminarEventoVisita } from '../../lib/googleCalendar';
import { fechaVisitaCorta, hoyLocalIso } from '../../lib/fechas';
import { restaurarEventoVisita } from '../visitas/cambiarEstadoVisita';
import { useToast } from '../../hooks/useToast';
import { useConfirmar } from '../../hooks/useConfirm';
import { Table } from '../../components/ui/Table';
import { AccionesFila, type AccionRapida } from '../../components/ui/AccionesFila';
import type { Visita } from '../visitas/types';
import type { Presupuesto } from '../finanzas/presupuestos/types';
import type { Factura } from '../finanzas/facturas/types';
import type { Proveedor } from '../finanzas/proveedores/types';
import { recontabilizarFactura } from '../../lib/pagosFactura';

type Tabla = 'visitas' | 'presupuestos' | 'facturas' | 'proveedores';

// Mismo patrón que ClientePrivacidadTab.tsx (purga RGPD) — el bucket 'galeria' es público, así que
// la URL guardada en cada foto es la URL pública completa, no un path de Storage.
const BUCKET_GALERIA = 'galeria';
function pathGaleriaDesdeUrl(url: string): string | null {
  const marca = `/storage/v1/object/public/${BUCKET_GALERIA}/`;
  const idx = url.indexOf(marca);
  return idx === -1 ? null : url.slice(idx + marca.length);
}

function fechaHora(iso: string | null | undefined) {
  if (!iso) return '—';
  return new Date(iso).toLocaleString('es', { day: '2-digit', month: 'short', year: '2-digit', hour: '2-digit', minute: '2-digit' });
}

function useSeccionPapelera<T extends { id: string; eliminado_en?: string | null; eliminado_por?: string | null }>(
  tabla: Tabla,
  limpiarRelacionados: (id: string) => Promise<void>,
  // Aviso adicional a insertar en el mensaje de confirmación antes de purgar (p. ej. si quedan
  // documentos activos vinculados) — devuelve '' si no hay nada que avisar.
  avisoExtra?: (id: string) => Promise<string>,
  // Efecto adicional (best-effort) tras restaurar una fila — hoy solo lo usa TablaFacturas, para
  // regenerar en el libro diario los asientos que se reversaron al mover la factura a la papelera
  // (ver rectificarSiHaceFalta en FacturasPage.tsx).
  alRestaurar?: (fila: T) => Promise<void>,
) {
  const toast = useToast();
  const confirmar = useConfirmar();
  const queryClient = useQueryClient();

  const { data, isLoading } = useQuery({
    queryKey: [tabla, 'papelera'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from(tabla)
        .select('*')
        .not('eliminado_en', 'is', null)
        .order('created_at', { ascending: false });
      if (error) throw error;
      return data as T[];
    },
  });

  const invalidar = () => {
    queryClient.invalidateQueries({ queryKey: [tabla, 'papelera'] });
    queryClient.invalidateQueries({ queryKey: [tabla] });
  };

  const restaurarMutation = useMutation({
    mutationFn: async (fila: T) => {
      const { error } = await supabase.from(tabla).update({ eliminado_en: null, eliminado_por: null }).eq('id', fila.id);
      if (error) throw error;
      return fila;
    },
    onSuccess: async (fila) => {
      invalidar();
      toast.success('Restaurado');
      if (alRestaurar) {
        try {
          await alRestaurar(fila);
        } catch (error) {
          toast.warning(`Restaurado, pero hubo un problema al sincronizar datos relacionados: ${(error as Error).message}`);
        }
      }
    },
    onError: (error) => toast.error(error.message),
  });

  const eliminarDefinitivoMutation = useMutation({
    mutationFn: async (id: string) => {
      await limpiarRelacionados(id);
      const { error } = await supabase.from(tabla).delete().eq('id', id);
      if (error) throw error;
    },
    onSuccess: () => {
      invalidar();
      toast.success('Eliminado definitivamente');
    },
    onError: (error) => toast.error(error.message),
  });

  const handleRestaurar = (fila: T) => restaurarMutation.mutate(fila);

  const handleEliminarDefinitivo = async (id: string) => {
    const aviso = avisoExtra ? await avisoExtra(id) : '';
    const confirmado = await confirmar({
      titulo: '¿Eliminar definitivamente?',
      mensaje: `Esta acción no se puede deshacer. El registro y sus notas/eventos vinculados se borrarán para siempre.${aviso}`,
      textoConfirmar: 'Eliminar definitivamente',
      peligroso: true,
    });
    if (!confirmado) return;
    eliminarDefinitivoMutation.mutate(id);
  };

  return { data: data ?? [], isLoading, handleRestaurar, handleEliminarDefinitivo };
}

function nombreVisita(v: Visita) {
  return v.es_empresa && v.empresa_nombre ? v.empresa_nombre : `${v.nombre} ${v.apellidos}`.trim();
}

function TablaVisitas() {
  const { data, isLoading, handleRestaurar, handleEliminarDefinitivo } = useSeccionPapelera<Visita>(
    'visitas',
    async (id) => {
      // Desde 2026-10-01 el evento ya se borra al mover la visita a la papelera (y se recrea al
      // restaurarla); esto cubre las visitas que entraron en la papelera antes de ese cambio.
      const { data: visita, error: errorLectura } = await supabase
        .from('visitas')
        .select('google_event_id')
        .eq('id', id)
        .maybeSingle();
      if (errorLectura) throw errorLectura;
      if (visita?.google_event_id) {
        try {
          await eliminarEventoVisita(visita.google_event_id);
        } catch (error) {
          console.warn('No se pudo borrar el evento de Google Calendar al purgar la visita:', (error as Error).message);
        }
      }
      // galeria.visita_id no tiene FK (ni cascade ni set null) — a diferencia de
      // presupuestos/facturas/gastos, purgar la visita dejaba estas filas y sus fotos en el bucket
      // público 'galeria' huérfanas para siempre, sin limpieza (bug real corregido 2026-08-18; el
      // flujo RGPD de ClientePrivacidadTab.tsx sí lo hacía bien, mismo patrón reutilizado aquí).
      const { data: proyectosGaleria, error: errorLecturaGaleria } = await supabase
        .from('galeria')
        .select('id, fotos')
        .eq('visita_id', id);
      if (errorLecturaGaleria) throw errorLecturaGaleria;
      const rutasFotos = (proyectosGaleria ?? [])
        .flatMap((g) => (g.fotos as { url: string }[] | null) ?? [])
        .map((f) => pathGaleriaDesdeUrl(f.url))
        .filter((p): p is string => !!p);
      if (rutasFotos.length > 0) {
        const { error: errorStorage } = await supabase.storage.from(BUCKET_GALERIA).remove(rutasFotos);
        if (errorStorage) console.warn('No se pudieron borrar todas las fotos de galería en Storage:', errorStorage.message);
      }
      if (proyectosGaleria && proyectosGaleria.length > 0) {
        const { error: errorGaleria } = await supabase.from('galeria').delete().eq('visita_id', id);
        if (errorGaleria) throw errorGaleria;
      }
      // notas_cliente.visita_id ya tiene ON DELETE CASCADE real en BD — el DELETE manual que había
      // aquí era redundante (código muerto que podía confundir sobre qué hace falta limpiar a
      // mano, corregido 2026-08-18); se borran solas al eliminar la fila de visitas más abajo.
    },
    async (id) => {
      const aviso = await avisoDocumentosActivosDeVisita(id);
      return aviso ? `${aviso} Se quedarán sin cliente vinculado tras la purga (las fotos de galería sí se borrarán).` : '';
    },
    // La visita perdió su evento de Calendar al ir a la papelera: se vuelve a crear si sigue
    // pendiente y no ha pasado (sin email al equipo).
    async (v) => {
      (await restaurarEventoVisita(v, hoyLocalIso())).forEach((aviso) => console.warn(aviso));
    },
  );

  return (
    <Table<Visita>
      loading={isLoading}
      data={data}
      emptyMessage="No hay visitas en la papelera"
      columns={[
        { key: 'nombre', label: 'Cliente', render: (v) => nombreVisita(v) },
        { key: 'fecha_visita', label: 'Fecha visita', render: (v) => fechaVisitaCorta(v.fecha_visita) },
        { key: 'eliminado_por', label: 'Eliminado por', render: (v) => v.eliminado_por ?? '—' },
        { key: 'eliminado_en', label: 'Eliminado el', render: (v) => fechaHora(v.eliminado_en) },
        {
          key: 'acciones',
          label: '',
          sortable: false,
          render: (v) => (
            <AccionesFila
              rapidas={
                [
                  { icon: RotateCcw, label: 'Restaurar', tono: 'brand', onClick: () => handleRestaurar(v) },
                  { icon: Trash2, label: 'Eliminar definitivamente', tono: 'peligro', onClick: () => handleEliminarDefinitivo(v.id) },
                ] as AccionRapida[]
              }
              menu={[]}
            />
          ),
        },
      ]}
    />
  );
}

function TablaPresupuestos() {
  const { data, isLoading, handleRestaurar, handleEliminarDefinitivo } = useSeccionPapelera<Presupuesto>(
    'presupuestos',
    async (id) => {
      // Con facturas o planning vinculados no se purga: las FK son ON DELETE SET NULL y la factura
      // final perdía la deducción de sus acomptes y el planning su obra, sin ningún aviso
      // (auditoría 2026-10-01). Se puede restaurar en su lugar.
      const [facturas, proyectos] = await Promise.all([
        supabase.from('facturas').select('numero').eq('presupuesto_id', id),
        supabase.from('proyectos').select('id').eq('presupuesto_id', id),
      ]);
      if (facturas.error) throw facturas.error;
      if (proyectos.error) throw proyectos.error;
      if ((facturas.data ?? []).length > 0 || (proyectos.data ?? []).length > 0) {
        const numeros = (facturas.data ?? []).map((f) => f.numero).filter(Boolean).join(', ');
        throw new Error(
          `No se puede eliminar definitivamente: tiene ${numeros ? `facturas (${numeros})` : ''}${numeros && (proyectos.data ?? []).length ? ' y ' : ''}${(proyectos.data ?? []).length ? 'un planning de obra' : ''} vinculados. Restáuralo si hace falta.`,
        );
      }
      const { error } = await supabase.from('documento_eventos').delete().eq('documento_tipo', 'presupuesto').eq('documento_id', id);
      if (error) throw error;
      const { error: errorFunnel } = await supabase.from('funnel_eventos').delete().eq('presupuesto_id', id);
      if (errorFunnel) throw errorFunnel;
    },
    async (id) => {
      // Desde 2026-12-10 mandar un presupuesto a la papelera cancela su enlace de firma
      // (documenso_estado = 'CANCELADO'). Este aviso queda para los que entraron antes o cuya
      // cancelación falló: si el cliente firma después de purgarlo, la firma se pierde en silencio.
      const { data: p, error } = await supabase
        .from('presupuestos')
        .select('documenso_envelope_id, documenso_estado, firmado')
        .eq('id', id)
        .maybeSingle();
      if (error) throw error;
      if (
        p?.documenso_envelope_id &&
        !p.firmado &&
        p.documenso_estado !== 'COMPLETED' &&
        p.documenso_estado !== 'CANCELADO'
      ) {
        return ' Este presupuesto tiene una firma electrónica enviada y todavía pendiente en Documenso — purgarlo no la cancela; si el cliente firma después, esa firma se perderá sin ningún aviso.';
      }
      return '';
    },
  );

  return (
    <Table<Presupuesto>
      loading={isLoading}
      data={data}
      emptyMessage="No hay presupuestos en la papelera"
      columns={[
        { key: 'numero', label: 'Número', render: (p) => p.numero ?? 'S/N' },
        { key: 'cliente_nombre', label: 'Cliente', render: (p) => p.cliente_nombre ?? '—' },
        { key: 'estado', label: 'Estado', render: (p) => p.estado },
        { key: 'eliminado_por', label: 'Eliminado por', render: (p) => p.eliminado_por ?? '—' },
        { key: 'eliminado_en', label: 'Eliminado el', render: (p) => fechaHora(p.eliminado_en) },
        {
          key: 'acciones',
          label: '',
          sortable: false,
          render: (p) => (
            <AccionesFila
              rapidas={
                [
                  { icon: RotateCcw, label: 'Restaurar', tono: 'brand', onClick: () => handleRestaurar(p) },
                  { icon: Trash2, label: 'Eliminar definitivamente', tono: 'peligro', onClick: () => handleEliminarDefinitivo(p.id) },
                ] as AccionRapida[]
              }
              menu={[]}
            />
          ),
        },
      ]}
    />
  );
}

function TablaFacturas() {
  // Sin "Eliminar definitivamente" a propósito: el número de factura es secuencial y sin huecos
  // por ley (Code de commerce art. A123-12 en FR, RD 1619/2012 en ES) — borrar físicamente una
  // factura ya numerada rompe esa secuencia. Solo se puede restaurar; para anular una factura de
  // verdad hay que emitir una factura rectificativa, no borrar el registro.
  const queryClient = useQueryClient();
  const { data, isLoading, handleRestaurar } = useSeccionPapelera<Factura>(
    'facturas',
    async (id) => {
      const { error } = await supabase.from('documento_eventos').delete().eq('documento_tipo', 'factura').eq('documento_id', id);
      if (error) throw error;
    },
    undefined,
    // Espejo exacto de rectificarSiHaceFalta en FacturasPage.tsx, en sentido contrario: al
    // restaurar una factura de Francia (no estructura_anterior) se regenera su asiento de emisión
    // y, por cada pago real que tenga en pagos_factura (la papelera nunca los toca), su propio
    // asiento de cobro con su fecha e importe reales — no un único cobro por el monto_pagado
    // acumulado, que perdería la fecha de cada pago si hubo más de uno.
    async (f) => {
      // Anula lo que siga vivo y regenera emisión + un cobro por pago real: si la factura se mandó a
      // la papelera por una vía que no anuló sus asientos, restaurarla ya no los duplica.
      await recontabilizarFactura(f);
      queryClient.invalidateQueries({ queryKey: ['asientos_contables'] });
    },
  );

  return (
    <div>
      <p className="text-xs text-gray-500 px-3 pt-3">
        Las facturas no se pueden borrar para siempre — la numeración es correlativa por ley. Solo se pueden restaurar.
      </p>
      <Table<Factura>
        loading={isLoading}
        data={data}
        emptyMessage="No hay facturas en la papelera"
        columns={[
          { key: 'numero', label: 'Número', render: (f) => f.numero ?? 'S/N' },
          { key: 'cliente_nombre', label: 'Cliente', render: (f) => f.cliente_nombre ?? '—' },
          { key: 'estado_cobro', label: 'Estado', render: (f) => f.estado_cobro },
          { key: 'eliminado_por', label: 'Eliminado por', render: (f) => f.eliminado_por ?? '—' },
          { key: 'eliminado_en', label: 'Eliminado el', render: (f) => fechaHora(f.eliminado_en) },
          {
            key: 'acciones',
            label: '',
            sortable: false,
            render: (f) => (
              <AccionesFila
                rapidas={[{ icon: RotateCcw, label: 'Restaurar', tono: 'brand', onClick: () => handleRestaurar(f) }] as AccionRapida[]}
                menu={[]}
              />
            ),
          },
        ]}
      />
    </div>
  );
}

// Proveedores (2026-12-10): al purgar, sus gastos se quedan sin proveedor (FK ON DELETE SET NULL);
// se avisa antes con cuántos son.
function TablaProveedores() {
  const { data, isLoading, handleRestaurar, handleEliminarDefinitivo } = useSeccionPapelera<Proveedor>(
    'proveedores',
    async () => {},
    async (id) => {
      const { count, error } = await supabase
        .from('gastos')
        .select('id', { count: 'exact', head: true })
        .eq('proveedor_id', id);
      if (error) throw error;
      return count
        ? ` Tiene ${count} gasto(s) vinculado(s): no se borran, pero se quedarán sin proveedor.`
        : '';
    },
  );

  return (
    <Table<Proveedor>
      loading={isLoading}
      data={data}
      emptyMessage="No hay proveedores en la papelera"
      columns={[
        { key: 'razon_social', label: 'Razón social', render: (p) => p.razon_social ?? '—' },
        { key: 'identificador', label: 'CIF / SIRET', render: (p) => p.identificador ?? '—' },
        { key: 'eliminado_por', label: 'Eliminado por', render: (p) => p.eliminado_por ?? '—' },
        { key: 'eliminado_en', label: 'Eliminado el', render: (p) => fechaHora(p.eliminado_en) },
        {
          key: 'acciones',
          label: '',
          sortable: false,
          render: (p) => (
            <AccionesFila
              rapidas={
                [
                  { icon: RotateCcw, label: 'Restaurar', tono: 'brand', onClick: () => handleRestaurar(p) },
                  { icon: Trash2, label: 'Eliminar definitivamente', tono: 'peligro', onClick: () => handleEliminarDefinitivo(p.id) },
                ] as AccionRapida[]
              }
              menu={[]}
            />
          ),
        },
      ]}
    />
  );
}

export default function PapeleraPage() {
  const [tab, setTab] = useState<Tabla>('visitas');

  return (
    <div className="flex flex-col gap-4">
      <div>
        <h1 className="text-lg font-semibold text-gray-900">Papelera</h1>
        <p className="text-sm text-gray-600">
          Visitas, presupuestos, facturas y proveedores eliminados. Puedes restaurarlos o borrarlos para siempre.
        </p>
      </div>

      <div className="flex items-center gap-2 flex-wrap">
        {(
          [
            { value: 'visitas', label: 'Visitas' },
            { value: 'presupuestos', label: 'Presupuestos' },
            { value: 'facturas', label: 'Facturas' },
            { value: 'proveedores', label: 'Proveedores' },
          ] as const
        ).map((t) => (
          <button
            key={t.value}
            onClick={() => setTab(t.value)}
            className={`px-3 py-1.5 rounded-sm text-xs font-semibold uppercase tracking-wide border transition-colors ${
              tab === t.value ? 'bg-brand text-white border-brand' : 'bg-surface border-gray-200 text-gray-600 hover:border-brand'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      <div className="bg-surface border border-gray-200 rounded-sm overflow-hidden">
        {tab === 'visitas' && <TablaVisitas />}
        {tab === 'presupuestos' && <TablaPresupuestos />}
        {tab === 'facturas' && <TablaFacturas />}
        {tab === 'proveedores' && <TablaProveedores />}
      </div>
    </div>
  );
}
