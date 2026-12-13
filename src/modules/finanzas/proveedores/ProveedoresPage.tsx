import { useMemo, useState } from 'react';
import { hoyLocalIso } from '../../../lib/fechas';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Search, Archive, Phone, MessageCircle, Mail, Plus, FolderOpen } from 'lucide-react';
import JSZip from 'jszip';
import { mensajeError } from '../../../lib/mensajeError';
import { supabase } from '../../../lib/supabase';
import { useToast } from '../../../hooks/useToast';
import { useAuth } from '../../../hooks/useAuth';
import { useConfirmar } from '../../../hooks/useConfirm';
import { useSeleccionMultiple } from '../../../hooks/useSeleccionMultiple';
import { Button } from '../../../components/ui/Button';
import { Select } from '../../../components/ui/Select';
import { Input } from '../../../components/ui/Input';
import { BotonExportar } from '../../../components/ui/BotonExportar';
import { BulkActionsBar } from '../../../components/ui/BulkActionsBar';
import { DropdownMenu } from '../../../components/ui/DropdownMenu';
import { DescargarZipModal } from '../../../components/ui/DescargarZipModal';
import { generarPdfListadoProveedores } from '../../../lib/generarPdfListadoProveedores';
import type { Proveedor } from './types';
import { ProveedorForm } from './ProveedorForm';
import { ProveedorPreview } from './ProveedorPreview';
import { GRUPOS_CATEGORIA } from '../gastos/categorias';
import { formatearPrecioEntero } from '../lineas';
import { fechaCorta } from '../../../lib/fechas';
import { normalizarNombre } from '../../clientes/types';
import {
  SIN_CUENTA,
  datosQueFaltan,
  digitosTelefono,
  grupoDeCuenta,
  inicialesProveedor,
  resumenGastosPorProveedor,
  type GastoResumen,
} from './directorio';

// Secciones del directorio: los grupos de cuentas de Gastos más «Sin cuenta habitual».
const SECCIONES = [
  ...GRUPOS_CATEGORIA.map((g) => ({ id: g.id, nombre: g.nombre, icono: g.icono })),
  { id: SIN_CUENTA, nombre: 'Sin cuenta habitual', icono: FolderOpen },
];

const PAISES_FILTRO = [
  { value: 'Todos', label: 'Todos' },
  { value: 'España', label: 'España' },
  { value: 'Francia', label: 'Francia' },
];

export default function ProveedoresPage() {
  const toast = useToast();
  const { user } = useAuth();
  const nombreUsuarioActual = (user?.user_metadata?.nombre as string) || user?.email || 'Sistema';
  const confirmar = useConfirmar();
  const queryClient = useQueryClient();
  const [busqueda, setBusqueda] = useState('');
  const [seccion, setSeccion] = useState('Todos');
  const [proveedorEnPreview, setProveedorEnPreview] = useState<Proveedor | null>(null);
  const [proveedorEditando, setProveedorEditando] = useState<Proveedor | null>(null);
  const [creandoNuevo, setCreandoNuevo] = useState(false);
  const { seleccion, toggleFila, limpiar } = useSeleccionMultiple();

  const [zipAbierto, setZipAbierto] = useState(false);
  const [zipBusqueda, setZipBusqueda] = useState('');
  const [zipPais, setZipPais] = useState('Todos');
  const [generandoZip, setGenerandoZip] = useState(false);

  const { data: proveedores, isLoading } = useQuery({
    queryKey: ['proveedores'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('proveedores')
        .select('*')
        .is('eliminado_en', null)
        .order('created_at', { ascending: false });
      if (error) throw error;
      return data as Proveedor[];
    },
  });

  // Gasto del año y último gasto de cada proveedor (solo gastos pagados: los pendientes no cuentan
  // en ningún total hasta confirmarse).
  const { data: gastos } = useQuery({
    queryKey: ['gastos', 'resumen-por-proveedor'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('gastos')
        .select('proveedor_id, fecha, importe_base, importe_iva')
        .not('proveedor_id', 'is', null)
        .eq('estado_gasto', 'pagado');
      if (error) throw error;
      return data as GastoResumen[];
    },
  });
  const anio = hoyLocalIso().slice(0, 4);
  const resumen = useMemo(() => resumenGastosPorProveedor(gastos ?? [], anio), [gastos, anio]);

  // Papelera en vez de borrado definitivo (2026-12-10): se restaura o se purga desde /papelera.
  const moverAPapelera = async (ids: string[]) => {
    const { error } = await supabase
      .from('proveedores')
      .update({ eliminado_en: new Date().toISOString(), eliminado_por: nombreUsuarioActual })
      .in('id', ids);
    if (error) throw error;
  };

  // Gastos vinculados a unos proveedores (también en el borrado masivo, 2026-12-10).
  const contarGastosVinculados = async (ids: string[]): Promise<number> => {
    const { count, error } = await supabase
      .from('gastos')
      .select('id', { count: 'exact', head: true })
      .in('proveedor_id', ids);
    if (error) throw error;
    return count ?? 0;
  };

  const eliminarMutation = useMutation({
    mutationFn: (id: string) => moverAPapelera([id]),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['proveedores'] });
      toast.success('Proveedor movido a la papelera');
    },
    onError: (error) => toast.error(error.message),
  });

  const eliminarVariosMutation = useMutation({
    mutationFn: (ids: (string | number)[]) => moverAPapelera(ids as string[]),
    onSuccess: (_data, ids) => {
      queryClient.invalidateQueries({ queryKey: ['proveedores'] });
      toast.success(`${ids.length} proveedor(es) movido(s) a la papelera`);
      limpiar();
    },
    onError: (error) => toast.error(error.message),
  });

  const filtrados = useMemo(() => {
    if (!proveedores) return [];
    const q = normalizarNombre(busqueda.trim());
    // Orden aplicado aquí (GastoForm comparte la queryKey ['proveedores'] ordenada alfabéticamente):
    // dentro de cada sección, primero a quien más se le compra este año.
    const ordenados = [...proveedores].sort(
      (a, b) =>
        (resumen.get(b.id)?.total ?? 0) - (resumen.get(a.id)?.total ?? 0) ||
        (a.razon_social ?? '').localeCompare(b.razon_social ?? '', 'es'),
    );
    if (!q) return ordenados;
    return ordenados.filter((p) =>
      normalizarNombre(
        `${p.razon_social ?? ''} ${p.identificador ?? ''} ${p.direccion ?? ''} ${p.email ?? ''} ${p.telefono ?? ''}`,
      ).includes(q),
    );
  }, [proveedores, busqueda, resumen]);

  const secciones = useMemo(
    () =>
      SECCIONES.map((sec) => ({
        ...sec,
        proveedores: filtrados.filter((p) => grupoDeCuenta(p.cuenta_contable_habitual) === sec.id),
        totalSeccion: (proveedores ?? []).filter((p) => grupoDeCuenta(p.cuenta_contable_habitual) === sec.id).length,
      })).filter((sec) => sec.totalSeccion > 0),
    [filtrados, proveedores],
  );

  const paraZip = useMemo(() => {
    if (!proveedores) return [];
    const q = zipBusqueda.trim().toLowerCase();
    return proveedores.filter((p) => {
      if (zipPais !== 'Todos' && (p.pais ?? '') !== zipPais) return false;
      if (q && !`${p.razon_social ?? ''} ${p.identificador ?? ''}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [proveedores, zipBusqueda, zipPais]);

  const avisoGastos = (count: number) =>
    count
      ? ` Tiene${count > 1 ? 'n' : ''} ${count} gasto(s) vinculado(s): siguen igual, pero el proveedor deja de salir en el selector de gastos hasta que lo restaures.`
      : '';

  const handleEliminar = async (p: Proveedor) => {
    let count: number;
    try {
      count = await contarGastosVinculados([p.id]);
    } catch (error) {
      toast.error((error as Error).message);
      return;
    }
    if (!(await confirmar(`¿Mover el proveedor "${p.razon_social ?? ''}" a la Papelera?${avisoGastos(count)}`))) return;
    eliminarMutation.mutate(p.id);
  };

  const handleEliminarVarios = async () => {
    const ids = Array.from(seleccion) as string[];
    let count: number;
    try {
      count = await contarGastosVinculados(ids);
    } catch (error) {
      toast.error((error as Error).message);
      return;
    }
    if (!(await confirmar(`¿Mover ${ids.length} proveedor(es) a la Papelera?${avisoGastos(count)}`))) return;
    eliminarVariosMutation.mutate(ids);
  };

  const abrirZip = () => {
    setZipBusqueda(busqueda);
    setZipPais('Todos');
    setZipAbierto(true);
  };

  const handleDescargarZip = async () => {
    if (paraZip.length === 0) return;
    setGenerandoZip(true);
    try {
      const filtrosTexto = [zipPais !== 'Todos' ? `País: ${zipPais}` : null, zipBusqueda ? `Búsqueda: "${zipBusqueda}"` : null]
        .filter(Boolean)
        .join(' · ');
      const blob = await generarPdfListadoProveedores(paraZip, filtrosTexto);
      const zip = new JSZip();
      zip.file('proveedores.pdf', blob);
      const contenido = await zip.generateAsync({ type: 'blob' });
      const url = URL.createObjectURL(contenido);
      const enlace = document.createElement('a');
      enlace.href = url;
      enlace.download = `proveedores_${hoyLocalIso()}.zip`;
      enlace.click();
      URL.revokeObjectURL(url);
      toast.success(`${paraZip.length} proveedor(es) descargado(s) en ZIP`);
      setZipAbierto(false);
    } catch (err) {
      toast.error(mensajeError(err, 'No se pudo generar el ZIP'));
    } finally {
      setGenerandoZip(false);
    }
  };

  if (creandoNuevo) {
    return <ProveedorForm open onClose={() => setCreandoNuevo(false)} proveedor={null} />;
  }
  if (proveedorEditando) {
    return <ProveedorForm open onClose={() => setProveedorEditando(null)} proveedor={proveedorEditando} />;
  }
  if (proveedorEnPreview) {
    return (
      <ProveedorPreview
        proveedor={proveedorEnPreview}
        onVolver={() => setProveedorEnPreview(null)}
        onEditar={() => {
          setProveedorEditando(proveedorEnPreview);
          setProveedorEnPreview(null);
        }}
      />
    );
  }

  const total = proveedores?.length ?? 0;
  const visibles = secciones.filter((sec) => seccion === 'Todos' || seccion === sec.id);
  let indiceTarjeta = 0;

  return (
    <div>
      <div className="flex items-end gap-3 mb-5 flex-wrap">
        <div className="flex-1 min-w-[220px]">
          <h1 className="text-[22px] font-semibold text-gray-900 leading-tight">¿A quién le compramos?</h1>
          <p className="text-sm text-gray-500 mt-1">
            {total} proveedor{total === 1 ? '' : 'es'}, ordenados por la categoría de su cuenta habitual. Llama, escribe o abre
            su ficha.
          </p>
        </div>
        <div className="relative w-full sm:w-64">
          <Search size={14} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-gray-400" />
          <input
            value={busqueda}
            onChange={(e) => setBusqueda(e.target.value)}
            placeholder="Nombre, CIF/SIRET, dirección o email"
            aria-label="Buscar proveedores"
            className="w-full border border-gray-200 rounded-sm pl-8 pr-2.5 py-1.5 text-sm focus:border-brand focus:outline-none bg-surface"
          />
        </div>
        <BotonExportar
          nombreArchivo="proveedores.csv"
          filas={filtrados}
          columnas={[
            { key: 'razon_social', label: 'Razón social' },
            { key: 'pais', label: 'País' },
            { key: 'identificador', label: 'CIF / SIRET' },
            { key: 'identificador_extra', label: 'TVA / Identificador adicional' },
            { key: 'direccion', label: 'Dirección' },
            { key: 'telefono', label: 'Teléfono' },
            { key: 'email', label: 'Email' },
            { key: 'cuenta_contable_habitual', label: 'Cuenta contable habitual' },
          ]}
        />
        <Button variant="secondary" onClick={abrirZip} className="px-3 py-2 text-sm">
          <span className="flex items-center gap-1.5">
            <Archive size={14} />
            Descargar
          </span>
        </Button>
        <Button onClick={() => setCreandoNuevo(true)} className="px-4 py-2 text-sm">
          + Nuevo proveedor
        </Button>
      </div>

      <div className="flex gap-2 flex-wrap mb-5">
        {[{ id: 'Todos', nombre: 'Todos', icono: null, totalSeccion: total }, ...secciones].map((sec) => {
          const activo = seccion === sec.id;
          const Icono = sec.icono;
          return (
            <button
              key={sec.id}
              type="button"
              aria-pressed={activo}
              onClick={() => setSeccion(sec.id)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border text-xs font-medium transition-colors ${
                activo ? 'bg-brand border-brand text-white' : 'bg-surface border-gray-200 text-gray-600 hover:border-brand-hover'
              }`}
            >
              {Icono && <Icono size={13} className="opacity-80" />}
              {sec.nombre}
              <span className="opacity-70">{sec.totalSeccion}</span>
            </button>
          );
        })}
      </div>

      <BulkActionsBar
        count={seleccion.size}
        onCancelar={limpiar}
        acciones={[
          {
            label: 'Eliminar',
            variant: 'danger',
            onClick: handleEliminarVarios,
            disabled: eliminarVariosMutation.isPending,
          },
        ]}
      />

      {isLoading && <p className="text-sm text-gray-400">Cargando proveedores…</p>}
      {!isLoading && total === 0 && <p className="text-sm text-gray-400">No hay proveedores registrados.</p>}
      {!isLoading && total > 0 && visibles.every((sec) => sec.proveedores.length === 0) && (
        <p className="text-sm text-gray-500">Ningún proveedor coincide.</p>
      )}

      {/* Propuesta 2: al cambiar de oficio o de búsqueda las tarjetas se vuelven a montar y aparecen
          escalonadas (40 ms entre una y otra). */}
      <div key={`${seccion}|${busqueda}`}>
      {visibles.map((sec) => {
        if (sec.proveedores.length === 0) return null;
        const Icono = sec.icono;
        const totalGasto = sec.proveedores.reduce((x, p) => x + (resumen.get(p.id)?.total ?? 0), 0);
        return (
          <section key={sec.id} className="mb-6">
            <div className="flex items-center gap-2.5 mb-2.5">
              <span className="w-[30px] h-[30px] rounded-sm bg-brand-light text-brand grid place-items-center">
                <Icono size={16} />
              </span>
              <h2 className="text-[15px] font-semibold text-gray-900">{sec.nombre}</h2>
              <small className="ml-auto text-xs text-gray-400 tabular-nums">
                {sec.proveedores.length} proveedor{sec.proveedores.length === 1 ? '' : 'es'} · {formatearPrecioEntero(totalGasto)} en {anio}
              </small>
            </div>
            <div className="grid grid-cols-[repeat(auto-fill,minmax(270px,1fr))] gap-3">
              {sec.proveedores.map((p) => {
                const orden = indiceTarjeta++;
                const r = resumen.get(p.id);
                const falta = datosQueFaltan(p);
                const tel = digitosTelefono(p.telefono);
                const esFr = p.pais === 'Francia';
                return (
                  <article
                    key={p.id}
                    tabIndex={0}
                    onClick={() => setProveedorEnPreview(p)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') setProveedorEnPreview(p);
                    }}
                    style={{ animationDelay: `${orden * 40}ms` }}
                    className={`anim-tarjeta-prov bg-surface border rounded-sm p-4 flex flex-col gap-3 cursor-pointer hover:border-brand-hover focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand ${
                      seleccion.has(p.id) ? 'border-brand' : 'border-gray-200'
                    }`}
                  >
                    <div className="flex gap-3 items-start">
                      <div
                        className={`w-11 h-11 rounded-sm grid place-items-center font-semibold text-sm shrink-0 ${
                          esFr ? 'bg-brand-light text-brand' : 'bg-gray-100 text-gray-700'
                        }`}
                      >
                        {inicialesProveedor(p.razon_social)}
                      </div>
                      <div className="flex-1 min-w-0">
                        <h3 className="text-sm font-semibold text-gray-900 leading-snug">{p.razon_social || 'Sin nombre'}</h3>
                        <p className="text-xs text-gray-500 mt-0.5 truncate" title={p.direccion ?? undefined}>
                          {p.direccion || 'Sin dirección'}
                        </p>
                      </div>
                      <div className="flex items-center gap-1 shrink-0" onClick={(e) => e.stopPropagation()}>
                        {p.pais && (
                          <span
                            className={`px-2 rounded-full text-[11px] font-medium leading-[18px] ${
                              esFr ? 'bg-brand-light text-brand' : 'bg-gray-100 text-gray-600'
                            }`}
                          >
                            {esFr ? 'FR' : p.pais === 'España' ? 'ES' : p.pais}
                          </span>
                        )}
                        <input
                          type="checkbox"
                          checked={seleccion.has(p.id)}
                          onChange={() => toggleFila(p.id)}
                          aria-label={`Seleccionar ${p.razon_social ?? ''}`}
                          className="ml-1"
                        />
                        <DropdownMenu
                          acciones={[
                            { label: 'Editar', onClick: () => setProveedorEditando(p) },
                            { label: 'Eliminar', onClick: () => handleEliminar(p), destructivo: true },
                          ]}
                        />
                      </div>
                    </div>

                    <div className="flex gap-1.5" onClick={(e) => e.stopPropagation()}>
                      {[
                        { label: 'Llamar', icono: Phone, href: tel ? `tel:+${tel}` : null, titulo: p.telefono ?? 'Sin teléfono' },
                        { label: 'WhatsApp', icono: MessageCircle, href: tel ? `https://wa.me/${tel}` : null, titulo: p.telefono ?? 'Sin teléfono' },
                        { label: 'Email', icono: Mail, href: p.email ? `mailto:${p.email}` : null, titulo: p.email ?? 'Sin email' },
                      ].map((a) =>
                        a.href ? (
                          <a
                            key={a.label}
                            href={a.href}
                            target={a.label === 'WhatsApp' ? '_blank' : undefined}
                            rel="noopener noreferrer"
                            title={a.titulo}
                            className="flex-1 flex items-center justify-center gap-1 border border-gray-200 rounded-full min-h-[34px] text-xs text-gray-700 hover:bg-brand-light hover:border-brand-hover hover:text-brand transition-colors"
                          >
                            <a.icono size={13} />
                            {a.label}
                          </a>
                        ) : (
                          <span
                            key={a.label}
                            title={a.titulo}
                            aria-disabled="true"
                            className="flex-1 flex items-center justify-center gap-1 border border-gray-200 rounded-full min-h-[34px] text-xs text-gray-700 opacity-40 cursor-not-allowed"
                          >
                            <a.icono size={13} />
                            {a.label}
                          </span>
                        ),
                      )}
                    </div>

                    <div className="flex justify-between items-baseline border-t border-dashed border-gray-200 pt-2.5">
                      <div>
                        <b className="text-base font-semibold text-gray-900 tabular-nums">
                          {r?.total ? formatearPrecioEntero(r.total) : '—'}
                        </b>{' '}
                        <span className="text-[11.5px] text-gray-400">en {anio}</span>
                      </div>
                      <span className="text-[11.5px] text-gray-400">{r?.ultimo ? `último ${fechaCorta(r.ultimo)}` : 'aún sin gastos'}</span>
                    </div>
                    {falta.length > 0 && (
                      <span
                        className="self-start px-2 rounded-full text-[11px] font-medium leading-[18px]"
                        style={{ backgroundColor: 'rgb(var(--badge-pendiente-bg))', color: 'rgb(var(--badge-pendiente-text))' }}
                      >
                        Falta {falta.join(' y ')}
                      </span>
                    )}
                  </article>
                );
              })}
              {seccion === 'Todos' && !busqueda && sec.id === visibles.find((v) => v.proveedores.length > 0)?.id && (
                <button
                  type="button"
                  onClick={() => setCreandoNuevo(true)}
                  className="border border-dashed border-gray-300 rounded-sm grid place-items-center min-h-[170px] text-gray-500 hover:bg-surface transition-colors"
                >
                  <span className="flex flex-col items-center gap-1.5 text-sm">
                    <Plus size={18} />
                    Añadir proveedor
                  </span>
                </button>
              )}
            </div>
          </section>
        );
      })}
      </div>

      <DescargarZipModal
        open={zipAbierto}
        onClose={() => setZipAbierto(false)}
        titulo="Descargar proveedores en ZIP"
        cantidad={paraZip.length}
        generando={generandoZip}
        onDescargar={handleDescargarZip}
      >
        <div className="grid grid-cols-2 gap-3">
          <Select label="País" options={PAISES_FILTRO} value={zipPais} onChange={(e) => setZipPais(e.target.value)} />
          <Input
            label="Buscar por nombre o identificador"
            value={zipBusqueda}
            onChange={(e) => setZipBusqueda(e.target.value)}
          />
        </div>
        <p className="text-xs text-gray-400">
          El ZIP incluye un único PDF con el listado de los proveedores que coincidan (proveedores no tiene un
          documento individual como presupuestos o facturas).
        </p>
      </DescargarZipModal>
    </div>
  );
}
