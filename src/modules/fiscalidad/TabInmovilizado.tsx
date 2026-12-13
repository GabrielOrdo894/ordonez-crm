import { useEffect, useMemo, useState } from 'react';
import { hoyLocalIso } from '../../lib/fechas';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, Sparkles, Trash2, Boxes } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { useToast } from '../../hooks/useToast';
import { useConfirmar } from '../../hooks/useConfirm';
import { Modal } from '../../components/ui/Modal';
import { Input } from '../../components/ui/Input';
import { Select } from '../../components/ui/Select';
import { Button } from '../../components/ui/Button';
import { Table } from '../../components/ui/Table';
import { AccionesFila, type AccionRapida } from '../../components/ui/AccionesFila';
import { InfoTooltip } from '../../components/ui/InfoTooltip';
import { cuentaLabel } from '../finanzas/gastos/categorias';
import { CUENTAS_FR } from '../finanzas/gastos/types';
import {
  amortizacionAcumulada,
  calcularDotacionAnual,
  generarDotacionEjercicio,
  valorNetoContable,
  type ActivoInmovilizado,
} from '../../lib/inmovilizado';
import { registrarAsientoBajaInmovilizado } from '../../lib/asientosContables';
import { ResumenTitular } from './ResumenTitular';
import { formatearPrecio } from '../finanzas/lineas';

const CUENTAS_INMOVILIZADO = CUENTAS_FR.filter((c) => c.value.startsWith('20') || c.value.startsWith('21') || c.value === '231');

type FormState = {
  descripcion: string;
  cuenta_pcg: string;
  fecha_adquisicion: string;
  valor_adquisicion: number;
  duracion_anios: number;
};

function vacio(): FormState {
  return { descripcion: '', cuenta_pcg: CUENTAS_INMOVILIZADO[0]?.value ?? '2183', fecha_adquisicion: hoyLocalIso(), valor_adquisicion: 0, duracion_anios: 5 };
}

function ActivoForm({ open, onClose, activo }: { open: boolean; onClose: () => void; activo?: ActivoInmovilizado | null }) {
  const toast = useToast();
  const queryClient = useQueryClient();
  const [form, setForm] = useState<FormState>(vacio());

  useEffect(() => {
    if (!open) return;
    if (activo) {
      setForm({
        descripcion: activo.descripcion,
        cuenta_pcg: activo.cuenta_pcg,
        fecha_adquisicion: activo.fecha_adquisicion,
        valor_adquisicion: activo.valor_adquisicion,
        duracion_anios: activo.duracion_anios,
      });
    } else {
      setForm(vacio());
    }
  }, [open, activo]);

  const guardarMutation = useMutation({
    mutationFn: async () => {
      const nuevo = {
        descripcion: form.descripcion || null,
        cuenta_pcg: form.cuenta_pcg,
        fecha_adquisicion: form.fecha_adquisicion,
        valor_adquisicion: form.valor_adquisicion,
        duracion_anios: form.duracion_anios,
      };
      if (activo) {
        const { error } = await supabase.from('inmovilizado').update(nuevo).eq('id', activo.id);
        if (error) throw error;
        return;
      }
      const { error } = await supabase.from('inmovilizado').insert(nuevo);
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['inmovilizado'] });
      toast.success(activo ? 'Activo actualizado' : 'Activo dado de alta');
      onClose();
    },
    onError: (error) => toast.error(error.message),
  });

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={activo ? 'Editar activo' : 'Nuevo activo (inmovilizado)'}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancelar
          </Button>
          <Button
            onClick={() => guardarMutation.mutate()}
            disabled={guardarMutation.isPending || !form.descripcion.trim() || form.duracion_anios < 1}
          >
            {guardarMutation.isPending ? 'Guardando...' : 'Guardar'}
          </Button>
        </>
      }
    >
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div className="sm:col-span-2">
          <Input label="Descripción" value={form.descripcion} onChange={(e) => setForm((f) => ({ ...f, descripcion: e.target.value }))} />
        </div>
        <Select
          label="Cuenta PCG"
          options={CUENTAS_INMOVILIZADO.map((c) => ({ value: c.value, label: c.label }))}
          value={form.cuenta_pcg}
          onChange={(e) => setForm((f) => ({ ...f, cuenta_pcg: e.target.value }))}
        />
        <Input
          label="Fecha de adquisición"
          type="date"
          value={form.fecha_adquisicion}
          onChange={(e) => setForm((f) => ({ ...f, fecha_adquisicion: e.target.value }))}
        />
        <Input
          label="Valor de adquisición (€)"
          type="number"
          value={form.valor_adquisicion}
          onChange={(e) => setForm((f) => ({ ...f, valor_adquisicion: Number(e.target.value) }))}
        />
        <Input
          label="Duración de amortización (años)"
          type="number"
          min={1}
          value={form.duracion_anios}
          onChange={(e) => setForm((f) => ({ ...f, duracion_anios: Math.max(1, Number(e.target.value)) }))}
        />
      </div>
    </Modal>
  );
}

// El ejercicio seleccionado vive en FiscalidadPage (no aquí) — mismo patrón que TabIS/
// TabLiasseFiscale, para que se recuerde al moverte entre pestañas. Antes esta pestaña no tenía
// selector y "Generar dotación" solo podía apuntar al año calendario en curso: cerrando un
// ejercicio ya terminado (p. ej. en enero/febrero del año siguiente) no había forma de generar su
// dotación desde la UI (bug real, corregido 2026-09-10).
const ANIOS = [new Date().getFullYear() - 1, new Date().getFullYear()];

export function TabInmovilizado({ anio, onAnioChange }: { anio: number; onAnioChange: (anio: number) => void }) {
  const toast = useToast();
  const confirmar = useConfirmar();
  const queryClient = useQueryClient();
  const [formAbierto, setFormAbierto] = useState(false);
  const [editando, setEditando] = useState<ActivoInmovilizado | null>(null);
  const anioActual = anio;

  const { data: activos, isLoading } = useQuery({
    queryKey: ['inmovilizado'],
    queryFn: async () => {
      const { data, error } = await supabase.from('inmovilizado').select('*').order('created_at', { ascending: false });
      if (error) throw error;
      return data as ActivoInmovilizado[];
    },
  });

  const generarMutation = useMutation({
    mutationFn: (activo: ActivoInmovilizado) => generarDotacionEjercicio(activo, anioActual),
    onSuccess: (resultado) => {
      queryClient.invalidateQueries({ queryKey: ['gastos'] });
      queryClient.invalidateQueries({ queryKey: ['asientos_contables'] });
      if (resultado === 'generada') toast.success(`Dotación del ${anioActual} generada`);
      if (resultado === 'ya_existia') toast.warning(`Ya había una dotación generada para el ${anioActual}`);
      if (resultado === 'sin_importe') toast.warning('No hay importe que amortizar este año (fuera de la vida útil)');
    },
    onError: (error) => toast.error(error.message),
  });

  // Todas las dotaciones pendientes del ejercicio de una vez (2026-12-10): lo mismo que el botón de cada
  // activo (generarDotacionEjercicio, idempotente), solo para los que todavía no la tienen, con un
  // resumen antes de confirmar.
  const [generandoTodas, setGenerandoTodas] = useState(false);
  const handleGenerarTodas = async () => {
    const { data: existentes, error } = await supabase
      .from('gastos')
      .select('inmovilizado_id')
      .eq('cuenta_contable', '681')
      .not('inmovilizado_id', 'is', null)
      .gte('fecha', `${anioActual}-01-01`)
      .lte('fecha', `${anioActual}-12-31`);
    if (error) {
      toast.error(error.message);
      return;
    }
    const conDotacion = new Set((existentes ?? []).map((g) => g.inmovilizado_id as string));
    const pendientes = (activos ?? [])
      .filter((a) => !conDotacion.has(a.id))
      .map((a) => ({ activo: a, importe: calcularDotacionAnual(a, anioActual) }))
      .filter((p) => p.importe > 0);
    if (pendientes.length === 0) {
      toast.warning(`Ningún activo tiene pendiente la dotación de ${anioActual}`);
      return;
    }
    const total = pendientes.reduce((s, p) => s + p.importe, 0);
    const confirmado = await confirmar({
      titulo: `Generar dotaciones de ${anioActual}`,
      mensaje:
        `Se crearán ${pendientes.length} dotación${pendientes.length === 1 ? '' : 'es'} (cuenta 681, con su asiento, fecha 31/12/${anioActual}) por ${formatearPrecio(total)} en total:\n\n` +
        pendientes.map((p) => `• ${p.activo.descripcion}: ${formatearPrecio(p.importe)}`).join('\n'),
      textoConfirmar: 'Generar dotaciones',
    });
    if (!confirmado) return;
    setGenerandoTodas(true);
    let generadas = 0;
    const fallos: string[] = [];
    for (const p of pendientes) {
      try {
        if ((await generarDotacionEjercicio(p.activo, anioActual)) === 'generada') generadas++;
      } catch (errorDotacion) {
        fallos.push(`${p.activo.descripcion}: ${(errorDotacion as Error).message}`);
      }
    }
    setGenerandoTodas(false);
    queryClient.invalidateQueries({ queryKey: ['gastos'] });
    queryClient.invalidateQueries({ queryKey: ['asientos_contables'] });
    if (generadas > 0) toast.success(`${generadas} dotación${generadas === 1 ? '' : 'es'} de ${anioActual} generada${generadas === 1 ? '' : 's'}`);
    if (fallos.length > 0) toast.error(`No se pudieron generar: ${fallos.join(' · ')}`);
  };

  const handleBaja = async (activo: ActivoInmovilizado) => {
    const confirmado = await confirmar({
      titulo: 'Dar de baja el activo',
      mensaje: `"${activo.descripcion}" dejará de amortizarse a partir de hoy. Esto no borra las dotaciones ya generadas.`,
      textoConfirmar: 'Dar de baja',
    });
    if (!confirmado) return;
    const fechaBaja = hoyLocalIso();
    const { error } = await supabase.from('inmovilizado').update({ dado_de_baja_en: fechaBaja }).eq('id', activo.id);
    if (error) {
      toast.error(error.message);
      return;
    }
    // Genera el asiento de baja (débit 2801 + 675, crédit cuenta del activo) para que el Bilan deje
    // de arrastrar el VNC de un activo ya dado de baja — antes la baja no tocaba el libro diario en
    // absoluto (hallazgo real, auditoría 2026-09-21). Best-effort: si falla, el activo ya quedó
    // marcado como baja (lo importante para dejar de amortizar), así que se avisa pero no se revierte.
    const anioBaja = Number(fechaBaja.slice(0, 4));
    // Con la fecha de baja ya puesta: si no, la amortización contaba el año de la baja entero hasta
    // diciembre. Y antes de la baja se generan las dotaciones que falten (también la complementaria
    // del año de la baja, hasta la fecha de baja): si no, 28xx quedaba deudor y faltaba el 681
    // (auditoría 2026-10-01). Las de un periodo ya cerrado no se pueden generar: se avisa.
    const activoBaja = { ...activo, dado_de_baja_en: fechaBaja };
    for (let anio = Number(activo.fecha_adquisicion.slice(0, 4)); anio <= anioBaja; anio++) {
      try {
        await generarDotacionEjercicio(activoBaja, anio, anio === anioBaja ? fechaBaja : undefined);
      } catch (errorDotacion) {
        toast.warning(`No se pudo generar la dotación de ${anio}: ${(errorDotacion as Error).message}`);
      }
    }
    try {
      await registrarAsientoBajaInmovilizado(
        activoBaja,
        amortizacionAcumulada(activoBaja, anioBaja),
        valorNetoContable(activoBaja, anioBaja),
        fechaBaja,
      );
    } catch (errorAsiento) {
      toast.warning(`Activo dado de baja, pero no se pudo registrar el asiento contable: ${(errorAsiento as Error).message}`);
      queryClient.invalidateQueries({ queryKey: ['inmovilizado'] });
      return;
    }
    queryClient.invalidateQueries({ queryKey: ['inmovilizado'] });
    queryClient.invalidateQueries({ queryKey: ['asientos_contables'] });
    toast.success('Activo dado de baja');
  };

  const filas = useMemo(
    () =>
      // Orden aplicado aquí: useComptaFrancia comparte la queryKey ['inmovilizado'] sin .order().
      [...(activos ?? [])]
        .sort((a, b) => b.fecha_adquisicion.localeCompare(a.fecha_adquisicion))
        .map((a) => ({
        ...a,
        dotacionEsteAnio: calcularDotacionAnual(a, anioActual),
        acumulada: amortizacionAcumulada(a, anioActual),
        // Un activo dado de baja ya salió del balance: su valor neto es 0 (antes se quedaba congelado).
        vnc: a.dado_de_baja_en && a.dado_de_baja_en <= `${anioActual}-12-31` ? 0 : valorNetoContable(a, anioActual),
      })),
    [activos, anioActual],
  );

  const totales = useMemo(
    () => ({
      valorBruto: filas.reduce((s, f) => s + f.valor_adquisicion, 0),
      acumulada: filas.reduce((s, f) => s + f.acumulada, 0),
      vnc: filas.reduce((s, f) => s + f.vnc, 0),
    }),
    [filas],
  );

  return (
    <div className="flex flex-col gap-4">
      <Select
        label="Ejercicio"
        options={ANIOS.map((a) => ({ value: String(a), label: String(a) }))}
        value={String(anio)}
        onChange={(e) => onAnioChange(Number(e.target.value))}
        className="w-32"
      />

      <ResumenTitular icono={Boxes}>
        {filas.length === 0 ? (
          'Sin activos registrados todavía — da de alta el primero abajo.'
        ) : (
          <>
            <strong className="text-brand">{filas.length}</strong> activo{filas.length === 1 ? '' : 's'} registrado
            {filas.length === 1 ? '' : 's'}, con un valor neto contable total de{' '}
            <strong className="text-brand">{formatearPrecio(totales.vnc)}</strong>.
          </>
        )}
      </ResumenTitular>

      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div className="flex items-center gap-1.5">
          <p className="text-xs font-semibold uppercase tracking-widest text-gray-400">Registro de inmovilizado</p>
          <InfoTooltip>
            Alimenta directamente los tableaux 2054/2055 de la liasse fiscale. La amortización es lineal,
            prorrateada por meses completos desde la fecha de adquisición. "Generar dotación" crea el gasto del año
            en cuenta 681 y su asiento en el libro diario, igual que si lo hicieras a mano en Gastos.
          </InfoTooltip>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="secondary" onClick={handleGenerarTodas} disabled={generandoTodas || filas.length === 0}>
            <Sparkles size={14} className="inline mr-1 -mt-0.5" />
            {generandoTodas ? 'Generando...' : `Generar dotaciones del ejercicio ${anioActual}`}
          </Button>
          <Button onClick={() => { setEditando(null); setFormAbierto(true); }}>
            <Plus size={14} className="inline mr-1 -mt-0.5" />
            Nuevo activo
          </Button>
        </div>
      </div>

      <div className="bg-surface border border-gray-200 rounded-sm overflow-hidden">
        <Table
          loading={isLoading}
          data={filas}
          emptyMessage="Sin activos registrados todavía"
          onRowClick={(a) => { setEditando(a); setFormAbierto(true); }}
          columns={[
            { key: 'descripcion', label: 'Descripción' },
            { key: 'cuenta_pcg', label: 'Cuenta', render: (a) => cuentaLabel(a.cuenta_pcg) },
            { key: 'fecha_adquisicion', label: 'Adquisición' },
            { key: 'valor_adquisicion', label: 'Valor bruto', render: (a) => `${formatearPrecio(a.valor_adquisicion)}` },
            { key: 'acumulada', label: `Amort. acum. ${anioActual}`, render: (a) => `${formatearPrecio(a.acumulada)}` },
            { key: 'vnc', label: 'Valor neto contable', render: (a) => `${formatearPrecio(a.vnc)}` },
            { key: 'baja', label: 'Baja', render: (a) => a.dado_de_baja_en ?? '—' },
            {
              key: 'acciones',
              label: '',
              sortable: false,
              render: (a) => (
                <AccionesFila
                  rapidas={
                    [
                      {
                        icon: Sparkles,
                        label: `Generar dotación ${anioActual}`,
                        tono: 'brand',
                        onClick: () => generarMutation.mutate(a),
                      },
                      ...(a.dado_de_baja_en
                        ? []
                        : [{ icon: Trash2, label: 'Dar de baja', tono: 'peligro' as const, onClick: () => handleBaja(a) }]),
                    ] as AccionRapida[]
                  }
                  menu={[]}
                />
              ),
            },
          ]}
        />
      </div>

      {filas.length > 0 && (
        <div className="bg-brand-light rounded-sm px-4 py-3 grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div>
            <p className="text-xs uppercase tracking-wide text-gray-500">Valor bruto total</p>
            <p className="text-sm text-gray-900">{formatearPrecio(totales.valorBruto)}</p>
          </div>
          <div>
            <p className="text-xs uppercase tracking-wide text-gray-500">Amortización acumulada</p>
            <p className="text-sm text-gray-900">{formatearPrecio(totales.acumulada)}</p>
          </div>
          <div className="text-right">
            <p className="text-xs uppercase tracking-wide text-gray-500">Valor neto contable</p>
            <p className="text-base font-semibold text-brand">{formatearPrecio(totales.vnc)}</p>
          </div>
        </div>
      )}

      <ActivoForm open={formAbierto} onClose={() => setFormAbierto(false)} activo={editando} />
    </div>
  );
}
