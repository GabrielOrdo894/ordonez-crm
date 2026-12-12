import { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Copy, Download, ExternalLink, Eye } from 'lucide-react';
import { supabase } from '../../../lib/supabase';
import { useAuth } from '../../../hooks/useAuth';
import { useToast } from '../../../hooks/useToast';
import { useConfirmar } from '../../../hooks/useConfirm';
import { generarPdfPresupuesto } from '../../../lib/generarPdfPresupuesto';
import { enviarPresupuestoAFirmar } from '../../../lib/documenso';
import { conAvisoDescarga } from '../../../lib/conAvisoDescarga';
import { mensajeError } from '../../../lib/mensajeError';
import { Button } from '../../../components/ui/Button';
import { formatearPrecio } from '../lineas';
import {
  TEXTO_CHIP,
  avisoVersion,
  diffVersiones,
  difiereDeSnapshot,
  listarVersiones,
  presupuestoConVersion,
  type CambioVersion,
  type EntradaVersionRegistro,
  type FacturaDelPresupuesto,
  type ItemVersion,
} from './versiones';
import { aceptarPropuesta, invalidarPresupuesto, trabajarSobreVersion } from './versionesAcciones';
import type { Presupuesto, VersionPresupuesto } from './types';

// Versiones del presupuesto (2026-12-12, plan aprobado por Gabriel): chips de todas las versiones (sin límite) y,
// al elegir una, una franja de solo lectura con su PDF y lo que se puede hacer con ella. La vista previa del
// documento de la derecha la cambia la ficha (DocumentoDetalleInline) con la versión elegida.

/** Versiones guardadas de un presupuesto (misma queryKey y select en todas partes). */
export function useVersionesPresupuesto(presupuestoId: string | undefined) {
  return useQuery({
    queryKey: ['presupuesto_versiones', presupuestoId],
    enabled: !!presupuestoId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('presupuesto_versiones')
        .select('*')
        .eq('presupuesto_id', presupuestoId!)
        .order('orden');
      if (error) throw error;
      return data as VersionPresupuesto[];
    },
  });
}

const fechaChip = (iso: string) =>
  new Date(`${iso.slice(0, 10)}T12:00:00`).toLocaleDateString('es', { day: 'numeric', month: 'short' });
const fechaLarga = (iso: string) =>
  new Date(`${iso.slice(0, 10)}T12:00:00`).toLocaleDateString('es', { day: '2-digit', month: 'short', year: '2-digit' });

const COLOR_CHIP: Record<string, string> = {
  en_curso: 'bg-brand text-white',
  aceptada: 'bg-brand-light text-brand',
  propuesta: 'bg-amber-50 text-amber-800',
  reconstruida: 'bg-gray-100 text-gray-600',
  solo_resumen: 'bg-gray-100 text-gray-500',
};

type Props = {
  presupuesto: Presupuesto;
  versiones: VersionPresupuesto[];
  registro: EntradaVersionRegistro[];
  facturas: FacturaDelPresupuesto[];
  fechaAceptacion: string | null;
  seleccionada: string | null;
  onSeleccionar: (clave: string | null) => void;
  onEditarPropuesta: (v: VersionPresupuesto) => void;
};

export function VersionesPresupuesto({
  presupuesto: p,
  versiones,
  registro,
  facturas,
  fechaAceptacion,
  seleccionada,
  onSeleccionar,
  onEditarPropuesta,
}: Props) {
  const queryClient = useQueryClient();
  const toast = useToast();
  const confirmar = useConfirmar();
  const { user } = useAuth();
  const autor = (user?.user_metadata?.nombre as string) || user?.email || 'Equipo';
  const [descargando, setDescargando] = useState(false);

  const items = useMemo(() => listarVersiones(p, versiones, registro), [p, versiones, registro]);
  const item = items.find((i) => i.clave === seleccionada) ?? null;
  const v = item?.version ?? null;
  const enCurso = versiones.find((x) => x.id === p.version_id) ?? null;
  const esEnCurso = !!v && v.id === p.version_id;
  const esPropuesta = item?.chips.includes('propuesta') ?? false;
  const hayFacturaFinal = facturas.some((f) => f.tipo === 'normal');

  // Cambios respecto a la versión anterior con contenido (o los que guardó el registro, si es solo resumen).
  const cambios: CambioVersion[] = useMemo(() => {
    if (!item) return [];
    if (!item.version) return item.resumen?.datos?.cambios ?? [];
    const indice = items.indexOf(item);
    const previa = [...items.slice(0, indice)].reverse().find((i) => i.version)?.version;
    return previa ? diffVersiones(previa, item.version) : [];
  }, [item, items]);

  const contexto = { presupuesto: p, versiones, facturas, fechaAceptacion };

  const trabajarMutation = useMutation({
    mutationFn: async (version: VersionPresupuesto) => trabajarSobreVersion(p.id, version, autor),
    onSuccess: (avisos, version) => {
      invalidarPresupuesto(queryClient, p.id);
      onSeleccionar(null);
      if (avisos.length > 0) toast.warning(`La ${version.etiqueta} es ahora la versión en curso, pero ${avisos.join('; ')}.`);
      else toast.success(`La ${version.etiqueta} es ahora la versión en curso. Envía al cliente el enlace de firma nuevo.`);
    },
    onError: (error) => {
      invalidarPresupuesto(queryClient, p.id);
      toast.error(error.message);
    },
  });

  const aceptarMutation = useMutation({
    mutationFn: async (version: VersionPresupuesto) => aceptarPropuesta(p.id, version, autor),
    onSuccess: (avisos, version) => {
      invalidarPresupuesto(queryClient, p.id);
      onSeleccionar(null);
      if (avisos.length > 0) toast.warning(`${version.etiqueta} aceptada, pero ${avisos.join('; ')}.`);
      else toast.success(`${version.etiqueta} aceptada: la obra, los acomptes y la factura final salen ahora de ella.`);
    },
    onError: (error) => {
      invalidarPresupuesto(queryClient, p.id);
      toast.error(error.message);
    },
  });

  const enlaceMutation = useMutation({
    mutationFn: async (version: VersionPresupuesto) =>
      enviarPresupuestoAFirmar(presupuestoConVersion(p, version), {
        regenerar: !!version.documenso_signing_url,
        versionId: version.id,
      }),
    onSuccess: async (resultado) => {
      invalidarPresupuesto(queryClient, p.id);
      try {
        await navigator.clipboard.writeText(resultado.signingUrl);
        toast.success('Enlace de firma de la propuesta generado y copiado');
      } catch {
        toast.success('Enlace de firma de la propuesta generado');
      }
    },
    onError: (error) => toast.error(error.message),
  });

  const handleTrabajar = async (version: VersionPresupuesto) => {
    const avisos = avisoVersion({
      ...contexto,
      accion: 'restaurar',
      version,
      hayCambiosSinVersion: !enCurso || difiereDeSnapshot(p, enCurso),
    });
    const bloqueo = avisos.find((a) => a.nivel === 'bloqueo');
    if (bloqueo) {
      toast.error(bloqueo.texto);
      return;
    }
    const ok = await confirmar({
      titulo: `Trabajar sobre la ${version.etiqueta}`,
      mensaje: avisos.map((a) => a.texto).join('\n\n'),
      textoConfirmar: `Volver a la ${version.etiqueta}`,
    });
    if (ok) trabajarMutation.mutate(version);
  };

  const handleAceptar = async (version: VersionPresupuesto) => {
    const avisos = avisoVersion({ ...contexto, accion: 'aceptar_propuesta', version });
    const bloqueo = avisos.find((a) => a.nivel === 'bloqueo');
    if (bloqueo) {
      toast.error(bloqueo.texto);
      return;
    }
    const ok = await confirmar({
      titulo: `Marcar la ${version.etiqueta} como aceptada`,
      mensaje: [
        ...avisos.map((a) => a.texto),
        `Hazlo solo si el cliente ha aceptado la ${version.etiqueta}. Si la firma por Documenso, se marca sola.`,
      ].join('\n\n'),
      textoConfirmar: `Marcar ${version.etiqueta} como aceptada`,
    });
    if (ok) aceptarMutation.mutate(version);
  };

  const handleEditarPropuesta = (version: VersionPresupuesto) => {
    const bloqueo = avisoVersion({ ...contexto, accion: 'editar_propuesta', version }).find((a) => a.nivel === 'bloqueo');
    if (bloqueo) {
      toast.error(bloqueo.texto);
      return;
    }
    onEditarPropuesta(version);
  };

  const handleDescargar = async (version: VersionPresupuesto) => {
    setDescargando(true);
    try {
      await conAvisoDescarga(
        () => generarPdfPresupuesto(presupuestoConVersion(p, version), version.id === p.version_id ? undefined : version.etiqueta),
        toast,
      );
    } catch (err) {
      toast.error(mensajeError(err, 'No se pudo generar el PDF de esta versión'));
    } finally {
      setDescargando(false);
    }
  };

  const copiar = async (texto: string) => {
    try {
      await navigator.clipboard.writeText(texto);
      toast.success('Enlace copiado');
    } catch (err) {
      toast.error(mensajeError(err, 'No se pudo copiar el enlace'));
    }
  };

  if (items.length === 0) return null;

  const chip = (i: ItemVersion) => {
    const activo = i.clave === seleccionada || (!seleccionada && i.version?.id === p.version_id);
    return (
      <button
        key={i.clave}
        onClick={() => onSeleccionar(i.clave === seleccionada ? null : i.clave)}
        className={`text-left border rounded-sm px-2.5 py-1.5 text-xs min-w-[96px] hover:border-brand ${activo ? 'border-brand ring-1 ring-brand' : 'border-gray-200'}`}
      >
        <span className="block font-semibold text-gray-900">
          {i.etiqueta} <span className="font-normal text-gray-500">· {fechaChip(i.fecha)}</span>
        </span>
        <span className="block text-gray-800 tabular-nums">{i.total_ttc != null ? formatearPrecio(i.total_ttc) : '—'}</span>
        {i.chips.length > 0 && (
          <span className="flex flex-wrap gap-1 mt-1">
            {i.chips.map((c) => (
              <span key={c} className={`rounded-full px-1.5 py-px text-[10px] ${COLOR_CHIP[c]}`}>
                {TEXTO_CHIP[c]}
              </span>
            ))}
          </span>
        )}
      </button>
    );
  };

  const ocupado = trabajarMutation.isPending || aceptarMutation.isPending || enlaceMutation.isPending;

  return (
    <section className="bg-surface border border-gray-200 rounded-sm p-4">
      <p className="text-xs uppercase tracking-wide text-gray-500 mb-2">Versiones ({items.length})</p>
      <div className="flex flex-wrap gap-1.5">{items.map(chip)}</div>

      {item && (
        <div className="mt-3 border-t border-gray-100 pt-3 flex flex-col gap-2">
          {v && !esEnCurso && (
            <p className="bg-amber-50 border border-amber-200 text-amber-800 text-xs rounded-sm px-2.5 py-1.5 flex items-center gap-2">
              <Eye size={13} className="shrink-0" />
              Estás viendo la {v.etiqueta} (solo lectura) · {fechaLarga(item.fecha)} · {formatearPrecio(Number(v.total_ttc))} TTC
            </p>
          )}
          {v && esEnCurso && (
            <p className="text-xs text-gray-600">
              {v.etiqueta} es la versión en curso · {fechaLarga(item.fecha)} · {formatearPrecio(Number(v.total_ttc))} TTC
            </p>
          )}
          {!v && (
            <p className="bg-gray-50 border border-gray-200 text-gray-600 text-xs rounded-sm px-2.5 py-1.5">
              Solo resumen: de la {item.etiqueta} ({fechaLarga(item.fecha)}) solo se guardó el total y los cambios, no el
              documento.
            </p>
          )}
          {v?.motivo && <p className="text-xs text-gray-500">{v.motivo}</p>}

          {cambios.length > 0 && (
            <table className="w-full text-xs">
              <tbody>
                {cambios.map((c) => (
                  <tr key={c.ref + c.partida} className="border-b border-gray-100 last:border-0">
                    <td className="py-1 pr-2 text-gray-400 font-mono">{c.ref}</td>
                    <td className="py-1 pr-2 text-gray-700">{c.partida}</td>
                    <td className="py-1 text-right whitespace-nowrap">
                      <s className="text-gray-400">{String(c.antes)}</s> → {String(c.ahora)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}

          {v && esPropuesta && v.documenso_signing_url && (
            <div className="flex items-center gap-2">
              <span className="text-xs text-gray-500 truncate flex-1">{v.documenso_signing_url}</span>
              <Button size="sm" variant="secondary" onClick={() => copiar(v.documenso_signing_url!)}>
                <span className="flex items-center gap-1">
                  <Copy size={12} /> Copiar
                </span>
              </Button>
              <a
                href={v.documenso_signing_url}
                target="_blank"
                rel="noopener noreferrer"
                className="bg-white border border-gray-200 text-gray-700 px-2 py-1 rounded-sm text-xs flex items-center gap-1 hover:bg-brand-light"
              >
                <ExternalLink size={12} /> Abrir
              </a>
            </div>
          )}

          {v && (
            <div className="flex flex-wrap gap-2">
              <Button size="sm" variant="secondary" onClick={() => handleDescargar(v)} disabled={descargando}>
                <span className="flex items-center gap-1.5">
                  <Download size={13} />
                  {descargando ? 'Generando…' : 'Descargar PDF de esta versión'}
                </span>
              </Button>
              {!esEnCurso && p.estado !== 'Aceptado' && !hayFacturaFinal && (
                <Button size="sm" onClick={() => handleTrabajar(v)} disabled={ocupado}>
                  {trabajarMutation.isPending ? 'Restaurando…' : 'Trabajar sobre esta versión'}
                </Button>
              )}
              {esPropuesta && !hayFacturaFinal && (
                <>
                  <Button size="sm" variant="secondary" onClick={() => handleEditarPropuesta(v)} disabled={ocupado}>
                    Editar propuesta
                  </Button>
                  {p.tipo !== 'orientativo' && p.cliente_email && (
                    <Button size="sm" variant="secondary" onClick={() => enlaceMutation.mutate(v)} disabled={ocupado}>
                      {enlaceMutation.isPending
                        ? 'Generando…'
                        : v.documenso_signing_url
                          ? 'Generar nuevo enlace de firma'
                          : 'Obtener enlace de firma'}
                    </Button>
                  )}
                  <Button size="sm" onClick={() => handleAceptar(v)} disabled={ocupado}>
                    {aceptarMutation.isPending ? 'Guardando…' : `Marcar ${v.etiqueta} como aceptada`}
                  </Button>
                </>
              )}
              {!esEnCurso && (
                <Button size="sm" variant="secondary" onClick={() => onSeleccionar(null)}>
                  Volver a la versión en curso
                </Button>
              )}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
