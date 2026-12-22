import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { ArrowLeft, Building2, Star, User } from 'lucide-react';
import { useAuth } from '../../hooks/useAuth';
import { useToast } from '../../hooks/useToast';
import { Input } from '../../components/ui/Input';
import { Select } from '../../components/ui/Select';
import { Button } from '../../components/ui/Button';
import { MapsAutocomplete } from '../google/MapsAutocomplete';
import { buscarClienteRepetido, type ClienteRepetido } from './clienteRepetido';
import {
  CLIENTE_VACIO as EMPTY,
  registrarCliente,
  validarCliente,
  type DatosCliente as FormState,
  type ErroresCliente,
} from './registrarCliente';
import { zonaDefault } from '../visitas/datosVisita';
import { TelefonoInput } from '../../components/ui/TelefonoInput';
import { useCatalogosVisitas } from '../visitas/useCatalogosVisitas';
import type { Visita } from '../visitas/types';

export type ClienteFormPrefill = {
  nombre?: string;
  telefono?: string;
  email?: string;
  idioma?: string;
};

type ClienteFormProps = {
  onClose: () => void;
  onCreado?: (cliente: Visita) => void;
  prefill?: ClienteFormPrefill;
};

export function ClienteForm({ onClose, onCreado, prefill }: ClienteFormProps) {
  const { user } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const catalogos = useCatalogosVisitas();
  const nombreUsuarioActual = (user?.user_metadata?.nombre as string) || user?.email || 'Sistema';
  const [form, setForm] = useState<FormState>(() => ({
    ...EMPTY,
    nombre: prefill?.nombre ?? EMPTY.nombre,
    telefono: prefill?.telefono ?? EMPTY.telefono,
    email: prefill?.email ?? EMPTY.email,
    idioma: prefill?.idioma === 'Français' ? 'Français' : EMPTY.idioma,
  }));
  const [errors, setErrors] = useState<ErroresCliente>({});
  const [clienteRepetidor, setClienteRepetidor] = useState<ClienteRepetido | null>(null);

  const handlePaisChange = (pais: string) => {
    setForm((f) => ({ ...f, pais, zona: zonaDefault(pais) }));
  };

  const verificarClienteRepetidor = async () => {
    try {
      setClienteRepetidor(await buscarClienteRepetido(form.telefono, form.email));
    } catch (error) {
      toast.error((error as Error).message);
    }
  };

  const validar = (): boolean => {
    const nuevosErrores = validarCliente(form);
    setErrors(nuevosErrores);
    return Object.keys(nuevosErrores).length === 0;
  };

  const crearMutation = useMutation({
    mutationFn: () => registrarCliente(form, nombreUsuarioActual),
    onSuccess: ({ visita: data, avisos }) => {
      avisos.forEach((aviso) => toast.warning(aviso));
      queryClient.invalidateQueries({ queryKey: ['visitas'] });
      toast.success('Cliente registrado correctamente');
      if (onCreado) onCreado(data);
      else onClose();
    },
    onError: (error) => toast.error(error.message),
  });

  const handleGuardar = () => {
    if (!validar()) return;
    crearMutation.mutate();
  };

  return (
    <div className="max-w-2xl mx-auto animate-[scale-in_180ms_ease-out]">
      <div className="flex items-center justify-between gap-2 flex-wrap mb-5">
        <button
          onClick={onClose}
          className="flex items-center gap-1.5 text-sm text-gray-500 hover:text-gray-800"
        >
          <ArrowLeft size={15} />
          Volver a clientes
        </button>
        <Button onClick={handleGuardar} disabled={crearMutation.isPending}>
          {crearMutation.isPending ? 'Guardando...' : 'Guardar'}
        </Button>
      </div>

      <h1 className="text-xl font-bold text-gray-900 mb-1">Nuevo cliente</h1>
      <p className="text-sm text-gray-500 mb-6">Registra los datos de contacto del cliente.</p>

      <div className="flex flex-col gap-4">
        <section className="bg-surface border border-gray-200 rounded-sm p-4">
          <div className="flex items-center gap-2 border-b border-gray-200 pb-2.5 mb-4">
            <span className="w-6 h-6 rounded-full bg-brand text-white text-xs font-bold flex items-center justify-center shrink-0">
              1
            </span>
            <User size={14} className="text-brand" />
            <p className="text-sm font-semibold text-gray-900">Datos del cliente</p>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Input
              label="Nombre"
              required
              value={form.nombre}
              error={errors.nombre}
              onChange={(e) => setForm((f) => ({ ...f, nombre: e.target.value }))}
            />
            <Input
              label="Apellidos"
              required
              value={form.apellidos}
              error={errors.apellidos}
              onChange={(e) => setForm((f) => ({ ...f, apellidos: e.target.value }))}
            />
            <TelefonoInput
              value={form.telefono}
              error={errors.telefono}
              onChange={(telefono) => setForm((f) => ({ ...f, telefono }))}
              onBlur={verificarClienteRepetidor}
            />
            <Input
              label="Email"
              type="email"
              value={form.email}
              error={errors.email}
              onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))}
              onBlur={verificarClienteRepetidor}
            />
            {clienteRepetidor && (
              <div className="sm:col-span-2 bg-brand-light border border-gray-200 rounded-sm px-3 py-2 flex items-center gap-2 text-xs text-brand">
                <Star size={14} className="shrink-0" />
                <span>
                  Cliente conocido — {clienteRepetidor.nombre} ya tiene{' '}
                  {clienteRepetidor.totalObras} obra(s) registrada(s).
                </span>
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    navigate(`/clientes/${encodeURIComponent(clienteRepetidor.id)}`);
                  }}
                  className="ml-auto font-semibold underline hover:no-underline shrink-0"
                >
                  Ver ficha existente
                </button>
              </div>
            )}
            <Select
              label="Idioma"
              options={[
                { value: 'Español', label: 'Español' },
                { value: 'Français', label: 'Français' },
              ]}
              value={form.idioma}
              onChange={(e) => setForm((f) => ({ ...f, idioma: e.target.value }))}
            />
          </div>
        </section>

        <section className="bg-surface border border-gray-200 rounded-sm p-4">
          <div className="flex items-center gap-2 border-b border-gray-200 pb-2.5 mb-4">
            <span className="w-6 h-6 rounded-full bg-brand text-white text-xs font-bold flex items-center justify-center shrink-0">
              2
            </span>
            <p className="text-sm font-semibold text-gray-900">Dirección</p>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="sm:col-span-2">
              <MapsAutocomplete
                label="Dirección completa"
                value={form.direccion}
                error={errors.direccion}
                // Al teclear se descartan las coordenadas del lugar elegido antes: si no, una dirección
                // reescrita a mano conservaba lat/lng del sitio anterior y el kilometraje salía mal
                // (auditoría 2026-10-01). Al elegir un lugar, onSelect las vuelve a poner.
                onChange={(direccion) => setForm((f) => ({ ...f, direccion, lat: null, lng: null }))}
                onSelect={(lugar) =>
                  setForm((f) => ({
                    ...f,
                    direccion: lugar.direccion,
                    lat: lugar.lat,
                    lng: lugar.lng,
                    pais: lugar.pais || f.pais,
                    zona: lugar.pais && lugar.pais !== f.pais ? zonaDefault(lugar.pais) : f.zona,
                  }))
                }
              />
            </div>
            <div className="sm:col-span-2">
              <Input
                label="Piso / puerta / referencia (opcional)"
                hint="Ej.: 2º piso, puerta B — étage 4, porte gauche"
                value={form.direccion_extra}
                onChange={(e) => setForm((f) => ({ ...f, direccion_extra: e.target.value }))}
              />
            </div>
            <Select
              label="País"
              required
              options={[
                { value: 'España', label: 'España' },
                { value: 'Francia', label: 'Francia' },
              ]}
              value={form.pais}
              onChange={(e) => handlePaisChange(e.target.value)}
            />
            <Select
              label="Zona"
              options={(form.pais === 'España' ? catalogos.zonasEs : catalogos.zonasFr).map(
                (v) => ({ value: v, label: v }),
              )}
              value={form.zona}
              onChange={(e) => setForm((f) => ({ ...f, zona: e.target.value }))}
            />
          </div>
        </section>

        <section className="bg-surface border border-gray-200 rounded-sm p-4">
          <div className="flex items-center gap-2 border-b border-gray-200 pb-2.5 mb-4">
            <span className="w-6 h-6 rounded-full bg-brand text-white text-xs font-bold flex items-center justify-center shrink-0">
              3
            </span>
            <Building2 size={14} className="text-brand" />
            <p className="text-sm font-semibold text-gray-900">Organización</p>
          </div>
          <label className="flex items-center gap-2 text-sm text-gray-700 mb-3">
            <input
              type="checkbox"
              checked={form.esEmpresa}
              onChange={(e) => setForm((f) => ({ ...f, esEmpresa: e.target.checked }))}
            />
            El cliente forma parte de una empresa u organización
          </label>
          {form.esEmpresa && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <Input
                label="Razón social"
                required
                value={form.empresaNombre}
                error={errors.empresaNombre}
                onChange={(e) => setForm((f) => ({ ...f, empresaNombre: e.target.value }))}
              />
              <Input
                label="CIF / SIRET"
                required
                value={form.empresaCif}
                error={errors.empresaCif}
                onChange={(e) => setForm((f) => ({ ...f, empresaCif: e.target.value }))}
              />
            </div>
          )}
          <div className="mt-4">
            <Input
              label="Cómo nos conoció / Referido por (opcional)"
              placeholder="Recomendación de un cliente, redes sociales, Google…"
              value={form.referidoPor}
              onChange={(e) => setForm((f) => ({ ...f, referidoPor: e.target.value }))}
            />
          </div>
        </section>
      </div>

      <div className="flex items-center justify-between gap-2 flex-wrap mt-5">
        <button
          onClick={onClose}
          className="flex items-center gap-1.5 text-sm text-gray-500 hover:text-gray-800"
        >
          <ArrowLeft size={15} />
          Volver a clientes
        </button>
        <Button onClick={handleGuardar} disabled={crearMutation.isPending}>
          {crearMutation.isPending ? 'Guardando...' : 'Guardar'}
        </Button>
      </div>
    </div>
  );
}
