import { useEffect, useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Pencil, Star } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { notaSistema } from '../../lib/notaSistema';
import { actualizarEtapaPipeline } from '../../lib/pipelineSync';
import { direccionEnDosLineas, urlGoogleMaps } from '../../lib/direcciones';
import { fechaVisitaCorta } from '../../lib/fechas';
import { useToast } from '../../hooks/useToast';
import { Button } from '../../components/ui/Button';
import { Input } from '../../components/ui/Input';
import { Select } from '../../components/ui/Select';
import { useCatalogosVisitas } from '../visitas/useCatalogosVisitas';
import { useEtiquetasClientes } from './useEtiquetasClientes';
import { ETIQUETAS_DISPONIBLES, COLOR_ETIQUETA } from './etiquetas';
import { ETAPAS_PIPELINE, formatearTelefonoVisual, normalizarTelefono, tieneCodigoPais } from './types';
import type { Cliente } from './types';

type FormEdicion = {
  nombre: string;
  apellidos: string;
  telefono: string;
  telefonoExtra: string;
  telefonoExtraTitular: string;
  email: string;
  idioma: string;
  direccion: string;
  direccion_extra: string;
  pais: string;
  zona: string;
  esEmpresa: boolean;
  empresaNombre: string;
  empresaCif: string;
  referidoPor: string;
};

function formDesdeVisita(v: Cliente['visitas'][number]): FormEdicion {
  return {
    nombre: v.nombre,
    apellidos: v.apellidos,
    telefono: v.telefono,
    telefonoExtra: v.telefono_extra ?? '',
    telefonoExtraTitular: v.telefono_extra_titular ?? '',
    email: v.email ?? '',
    idioma: v.idioma ?? 'Español',
    direccion: v.direccion ?? '',
    direccion_extra: v.direccion_extra ?? '',
    pais: v.pais ?? 'España',
    zona: v.zona ?? '',
    // es_empresa/empresa_nombre/empresa_cif se capturaban al crear el cliente pero no se podían
    // ver ni corregir después — para arreglar un CIF mal tecleado había que ir a Supabase
    // directamente (mejora real, auditoría de Clientes 2026-08-18).
    esEmpresa: v.es_empresa ?? false,
    empresaNombre: v.empresa_nombre ?? '',
    empresaCif: v.empresa_cif ?? '',
    referidoPor: v.referido_por ?? '',
  };
}

type Props = {
  cliente: Cliente;
  nombreUsuarioActual: string;
};

// «Datos y etiquetas» de la ficha por obra: lo que antes eran las pestañas Datos y Pipeline, más las
// etiquetas y los datos rápidos que vivían en la columna lateral de ClienteDetallePage.
export function ClienteDatosVista({ cliente, nombreUsuarioActual }: Props) {
  const navigate = useNavigate();
  const toast = useToast();
  const queryClient = useQueryClient();
  const catalogos = useCatalogosVisitas();
  const { etiquetasDe, alternar } = useEtiquetasClientes();
  const [editandoDatos, setEditandoDatos] = useState(false);
  const [formEdicion, setFormEdicion] = useState<FormEdicion | null>(null);
  const ultimaVisita = cliente.visitas[0];
  const primeraVisita = cliente.visitas[cliente.visitas.length - 1];

  useEffect(() => {
    setEditandoDatos(false);
  }, [cliente.telefono]);

  const iniciarEdicion = () => {
    setFormEdicion(formDesdeVisita(ultimaVisita));
    setEditandoDatos(true);
  };

  const guardarDatosMutation = useMutation({
    mutationFn: async (datos: FormEdicion) => {
      // Mismas reglas que al registrar una visita (auditoría 2026-10-01: aquí no se validaba nada).
      if (!datos.nombre.trim()) throw new Error('Falta el nombre.');
      if (!datos.telefono.trim() && !datos.email.trim()) throw new Error('Hace falta al menos el teléfono o el email.');
      if (datos.telefono.trim() && !tieneCodigoPais(datos.telefono)) throw new Error('Añade el prefijo del país al teléfono: +34 (España), +33 (Francia) u «Otro» con su prefijo (+41…).');
      if (datos.telefonoExtra.trim() && !tieneCodigoPais(datos.telefonoExtra)) throw new Error('Añade el prefijo del país al teléfono extra: +34 (España), +33 (Francia) u «Otro» con su prefijo (+41…).');
      if (datos.email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(datos.email.trim())) throw new Error('El email no tiene un formato válido.');
      // Los datos de contacto son del cliente, no de una visita: se cambian en TODAS sus visitas. Antes
      // solo en la última, y al cambiar el teléfono el cliente se partía en dos fichas.
      const { error: errorContacto } = await supabase
        .from('visitas')
        .update({
          nombre: datos.nombre,
          apellidos: datos.apellidos,
          telefono: datos.telefono.trim() ? formatearTelefonoVisual(datos.telefono) : '',
          telefono_extra: datos.telefonoExtra.trim() ? formatearTelefonoVisual(datos.telefonoExtra) : null,
          telefono_extra_titular: datos.telefonoExtra.trim() ? datos.telefonoExtraTitular.trim() || null : null,
          email: datos.email.trim() || null,
          idioma: datos.idioma,
          es_empresa: datos.esEmpresa,
          empresa_nombre: datos.esEmpresa ? datos.empresaNombre || null : null,
          empresa_cif: datos.esEmpresa ? datos.empresaCif || null : null,
          referido_por: datos.referidoPor || null,
        })
        .in('id', cliente.visitas.map((v) => v.id));
      if (errorContacto) throw errorContacto;
      // La dirección sí es de la obra (la última visita); si cambia, se descartan sus coordenadas
      // (el kilometraje y la ruta usaban las de la dirección anterior).
      const cambiaDireccion = datos.direccion !== (ultimaVisita.direccion ?? '');
      const { error } = await supabase
        .from('visitas')
        .update({
          direccion: datos.direccion,
          direccion_extra: datos.direccion_extra || null,
          pais: datos.pais,
          zona: datos.zona,
          ...(cambiaDireccion ? { lat: null, lng: null } : {}),
        })
        .eq('id', ultimaVisita.id);
      if (error) throw error;
      await notaSistema(ultimaVisita.id, `Datos del cliente actualizados por ${nombreUsuarioActual}`);
    },
    onSuccess: (_data, datos) => {
      queryClient.invalidateQueries({ queryKey: ['visitas'] });
      toast.success('Datos del cliente actualizados');
      setEditandoDatos(false);
      // La ficha se identifica por el teléfono (o el email): si cambió, se abre la nueva dirección
      // para no quedarse en "Cliente no encontrado".
      const nuevaClave = (datos.telefono.trim() ? normalizarTelefono(datos.telefono) : '') || datos.email.trim();
      if (nuevaClave && nuevaClave !== cliente.id && window.location.pathname.includes('/clientes/')) {
        navigate(`/clientes/${encodeURIComponent(nuevaClave)}`, { replace: true });
      }
    },
    onError: (error) => toast.error(error.message),
  });

  const moverPipelineMutation = useMutation({
    mutationFn: async (etapa: string) => {
      await actualizarEtapaPipeline(ultimaVisita.id, etapa, nombreUsuarioActual);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['visitas'] });
      toast.success('Pipeline actualizado');
    },
    onError: (error) => toast.error(error.message),
  });

  const etiquetasCliente = etiquetasDe(cliente.id);

  return (
    <div className="flex flex-col gap-6 text-sm">
      {!editandoDatos && (
        <div>
          <h2 className="text-lg font-semibold text-gray-900 mb-3">Datos del cliente</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 max-w-3xl">
            <Dato etiqueta="Teléfono">
              <p className="text-gray-900">{formatearTelefonoVisual(cliente.telefono) || '—'}</p>
              {ultimaVisita.telefono_extra && (
                <p className="text-xs text-gray-500 mt-0.5">
                  {formatearTelefonoVisual(ultimaVisita.telefono_extra)}
                  {ultimaVisita.telefono_extra_titular && ` · ${ultimaVisita.telefono_extra_titular}`}
                </p>
              )}
            </Dato>
            <Dato etiqueta="Email">
              <p className="text-gray-900 break-words">{cliente.email || '—'}</p>
            </Dato>
            <Dato etiqueta="Dirección (última visita)" ancho>
              {ultimaVisita.direccion ? (
                <a
                  href={urlGoogleMaps(ultimaVisita.direccion)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-gray-900 hover:text-brand hover:underline"
                  title="Abrir en Google Maps"
                >
                  {direccionEnDosLineas(ultimaVisita.direccion)
                    .filter(Boolean)
                    .map((linea, i) => (
                      <span key={i} className="block">
                        {linea}
                      </span>
                    ))}
                </a>
              ) : (
                <p className="text-gray-900">—</p>
              )}
              {ultimaVisita.direccion_extra && (
                <p className="text-xs text-gray-500 mt-0.5">{ultimaVisita.direccion_extra}</p>
              )}
            </Dato>
            <Dato etiqueta="Zona · país">
              <p className="text-gray-900">
                {cliente.zona} · {cliente.pais}
              </p>
            </Dato>
            <Dato etiqueta="Tipo de reforma">
              <p className="text-gray-900">{ultimaVisita.tipo || '—'}</p>
            </Dato>
            <Dato etiqueta="Idioma">
              <p className="text-gray-900">{ultimaVisita.idioma || '—'}</p>
            </Dato>
            <Dato etiqueta="Cliente desde">
              <p className="text-gray-900">
                {fechaVisitaCorta(primeraVisita.fecha_visita)} · {cliente.visitas.length} visita
                {cliente.visitas.length === 1 ? '' : 's'}
              </p>
            </Dato>
            {ultimaVisita.es_empresa && (
              <Dato etiqueta="Empresa" ancho>
                <p className="text-gray-900">
                  {ultimaVisita.empresa_nombre || '—'}
                  {ultimaVisita.empresa_cif && (
                    <span className="text-gray-500"> · CIF/SIRET: {ultimaVisita.empresa_cif}</span>
                  )}
                </p>
              </Dato>
            )}
            {ultimaVisita.referido_por && (
              <Dato etiqueta="Cómo nos conoció" ancho>
                <p className="text-gray-900">{ultimaVisita.referido_por}</p>
              </Dato>
            )}
          </div>
          <button
            onClick={iniciarEdicion}
            className="flex items-center gap-1.5 text-xs text-brand hover:underline mt-3"
          >
            <Pencil size={12} />
            Editar datos del cliente
          </button>
        </div>
      )}

      {editandoDatos && formEdicion && (
        <div>
          <h2 className="text-lg font-semibold text-gray-900 mb-3">Editar datos del cliente</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 max-w-3xl">
            <Input
              label="Nombre"
              value={formEdicion.nombre}
              onChange={(e) => setFormEdicion((f) => f && { ...f, nombre: e.target.value })}
            />
            <Input
              label="Apellidos"
              value={formEdicion.apellidos}
              onChange={(e) => setFormEdicion((f) => f && { ...f, apellidos: e.target.value })}
            />
            <Input
              label="Teléfono"
              type="tel"
              value={formEdicion.telefono}
              onChange={(e) => setFormEdicion((f) => f && { ...f, telefono: e.target.value })}
            />
            <Input
              label="Email"
              type="email"
              value={formEdicion.email}
              onChange={(e) => setFormEdicion((f) => f && { ...f, email: e.target.value })}
            />
            <Input
              label="Teléfono extra (opcional)"
              type="tel"
              hint="Con prefijo: +33, +34 u otro país con su +"
              value={formEdicion.telefonoExtra}
              onChange={(e) => setFormEdicion((f) => f && { ...f, telefonoExtra: e.target.value })}
            />
            <Input
              label="De quién es (opcional)"
              hint="Ej.: marido, hija, administrador"
              value={formEdicion.telefonoExtraTitular}
              onChange={(e) => setFormEdicion((f) => f && { ...f, telefonoExtraTitular: e.target.value })}
            />
            <div className="sm:col-span-2">
              <Input
                label="Dirección"
                value={formEdicion.direccion}
                onChange={(e) => setFormEdicion((f) => f && { ...f, direccion: e.target.value })}
              />
            </div>
            <div className="sm:col-span-2">
              <Input
                label="Piso / puerta / referencia (opcional)"
                hint="Ej.: 2º piso, puerta B — étage 4, porte gauche"
                value={formEdicion.direccion_extra}
                onChange={(e) => setFormEdicion((f) => f && { ...f, direccion_extra: e.target.value })}
              />
            </div>
            <Select
              label="País"
              options={[
                { value: 'España', label: 'España' },
                { value: 'Francia', label: 'Francia' },
              ]}
              value={formEdicion.pais}
              onChange={(e) =>
                setFormEdicion(
                  (f) =>
                    f && {
                      ...f,
                      pais: e.target.value,
                      zona: e.target.value === 'España' ? 'Irún' : 'Hendaye',
                    },
                )
              }
            />
            <Select
              label="Zona"
              options={(formEdicion.pais === 'España' ? catalogos.zonasEs : catalogos.zonasFr).map((v) => ({
                value: v,
                label: v,
              }))}
              value={formEdicion.zona}
              onChange={(e) => setFormEdicion((f) => f && { ...f, zona: e.target.value })}
            />
            <Select
              label="Idioma"
              options={[
                { value: 'Español', label: 'Español' },
                { value: 'Français', label: 'Français' },
              ]}
              value={formEdicion.idioma}
              onChange={(e) => setFormEdicion((f) => f && { ...f, idioma: e.target.value })}
            />
          </div>
          <label className="flex items-center gap-2 text-sm text-gray-700 mt-3 cursor-pointer">
            <input
              type="checkbox"
              checked={formEdicion.esEmpresa}
              onChange={(e) => setFormEdicion((f) => f && { ...f, esEmpresa: e.target.checked })}
            />
            El cliente forma parte de una empresa u organización
          </label>
          {formEdicion.esEmpresa && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mt-2 max-w-3xl">
              <Input
                label="Razón social"
                value={formEdicion.empresaNombre}
                onChange={(e) => setFormEdicion((f) => f && { ...f, empresaNombre: e.target.value })}
              />
              <Input
                label="CIF / SIRET"
                value={formEdicion.empresaCif}
                onChange={(e) => setFormEdicion((f) => f && { ...f, empresaCif: e.target.value })}
              />
            </div>
          )}
          <div className="mt-3 max-w-3xl">
            <Input
              label="Cómo nos conoció / Referido por (opcional)"
              value={formEdicion.referidoPor}
              onChange={(e) => setFormEdicion((f) => f && { ...f, referidoPor: e.target.value })}
            />
          </div>
          <div className="flex items-center gap-2 pt-3 mt-3 border-t border-gray-200">
            <Button
              size="sm"
              disabled={guardarDatosMutation.isPending}
              onClick={() => formEdicion && guardarDatosMutation.mutate(formEdicion)}
            >
              {guardarDatosMutation.isPending ? 'Guardando...' : 'Guardar'}
            </Button>
            <Button size="sm" variant="secondary" onClick={() => setEditandoDatos(false)}>
              Cancelar
            </Button>
          </div>
        </div>
      )}

      <div>
        <p className="text-xs uppercase tracking-wide text-gray-400 font-medium mb-2">Etiquetas</p>
        <div className="flex flex-wrap gap-1.5">
          {ETIQUETAS_DISPONIBLES.map((etiqueta) => {
            const activa = etiquetasCliente.includes(etiqueta);
            return (
              <button
                key={etiqueta}
                onClick={() => alternar(cliente.id, etiqueta, activa)}
                aria-pressed={activa}
                className={`text-xs font-medium rounded-full px-2.5 py-1 border ${
                  activa ? COLOR_ETIQUETA[etiqueta] : 'bg-surface text-gray-400 border-gray-200 hover:border-gray-300'
                }`}
              >
                {etiqueta}
              </button>
            );
          })}
        </div>
      </div>

      <div>
        <div className="flex items-center gap-3 mb-2">
          <p className="text-xs uppercase tracking-wide text-gray-400 font-medium">Etapa del pipeline</p>
          {cliente.visitas.length > 1 && (
            <span className="flex items-center gap-1 text-xs font-semibold text-amber-600">
              <Star size={12} /> Cliente fidelizado
            </span>
          )}
        </div>
        <div className="flex flex-wrap gap-2">
          {[...ETAPAS_PIPELINE, 'Perdido'].map((etapa) => (
            <button
              key={etapa}
              onClick={() => moverPipelineMutation.mutate(etapa)}
              disabled={moverPipelineMutation.isPending}
              className={`px-2.5 py-1 rounded-sm text-xs border ${
                ultimaVisita.estado_pipeline === etapa
                  ? 'bg-brand text-white border-brand'
                  : 'bg-surface border-gray-200 text-gray-600 hover:border-brand'
              }`}
            >
              {etapa}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

function Dato({ etiqueta, ancho, children }: { etiqueta: string; ancho?: boolean; children: ReactNode }) {
  return (
    <div className={`bg-surface border border-gray-200 rounded-sm px-3.5 py-3 ${ancho ? 'sm:col-span-2' : ''}`}>
      <p className="text-xs uppercase tracking-wide text-gray-400">{etiqueta}</p>
      {children}
    </div>
  );
}
