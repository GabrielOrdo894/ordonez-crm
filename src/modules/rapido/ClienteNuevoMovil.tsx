import { useRef, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Save } from 'lucide-react';
import { useAuth } from '../../hooks/useAuth';
import { useToast } from '../../hooks/useToast';
import { Input } from '../../components/ui/Input';
import { enfocarPrimerError } from '../../lib/enfocarError';
import { agruparClientes, type Cliente } from '../clientes/types';
import {
  CLIENTE_VACIO,
  registrarCliente,
  validarCliente,
  type DatosCliente,
} from '../clientes/registrarCliente';
import { conLugar } from '../visitas/datosVisita';
import { useCatalogosVisitas } from '../visitas/useCatalogosVisitas';
import { mensajeError } from './colaOffline';
import { CamposContacto, CamposDireccion, CLASE_CAMPOS } from './formularioContacto';
import { CLASE_PRINCIPAL } from './piezas';

// Cliente nuevo desde el creador de presupuestos del móvil (2026-12-22): la misma alta que ClienteForm.
// Necesita cobertura; sin ella se avisa y no se pierde lo escrito.

export function ClienteNuevoMovil({
  onCreado,
  onUsarExistente,
  onCancelar,
}: {
  onCreado: (c: Cliente) => void;
  onUsarExistente: (id: string) => void;
  onCancelar: () => void;
}) {
  const { user } = useAuth();
  const toast = useToast();
  const queryClient = useQueryClient();
  const catalogos = useCatalogosVisitas();
  const raiz = useRef<HTMLDivElement>(null);
  const [d, setD] = useState<DatosCliente>(CLIENTE_VACIO);
  const [intento, setIntento] = useState(false);
  const errores = intento ? validarCliente(d) : {};
  const cambiar = (c: Partial<DatosCliente>) => setD((x) => ({ ...x, ...c }));

  const guardar = useMutation({
    mutationFn: () =>
      registrarCliente(d, (user?.user_metadata?.nombre as string) || user?.email || 'Sistema'),
    onSuccess: ({ visita, avisos }) => {
      avisos.forEach((a) => toast.warning(a));
      queryClient.invalidateQueries({ queryKey: ['visitas'] });
      toast.success('Cliente registrado');
      onCreado(agruparClientes([visita])[0]);
    },
    onError: (e) => toast.error(mensajeError(e)),
  });
  const pulsar = () => {
    if (Object.keys(validarCliente(d)).length > 0) {
      setIntento(true);
      enfocarPrimerError(raiz.current);
      return;
    }
    if (!navigator.onLine) {
      toast.error('Sin conexión: un cliente nuevo solo se puede registrar con cobertura');
      return;
    }
    guardar.mutate();
  };

  return (
    <div ref={raiz} className="w-full max-w-[480px] mx-auto px-3.5 pt-4 pb-32">
      <p className="text-xs text-gray-600 px-1.5">Nuevo presupuesto · paso 1 de 3</p>
      <h1 className="px-1.5 mt-0.5 mb-3 text-[26px] leading-[1.1] font-semibold text-gray-900">
        Cliente nuevo
      </h1>
      <div className={CLASE_CAMPOS}>
        <CamposContacto
          datos={d}
          errores={errores}
          onCambio={cambiar}
          onUsarExistente={onUsarExistente}
        />
        <CamposDireccion
          datos={d}
          errores={errores}
          catalogos={catalogos}
          onLugar={(l) => setD((x) => conLugar(x, l, catalogos))}
          onCambio={cambiar}
        />
        <label className="flex items-center gap-3 min-h-12 text-sm text-gray-900">
          <input
            type="checkbox"
            checked={d.esEmpresa}
            onChange={(e) => cambiar({ esEmpresa: e.target.checked })}
            className="w-5 !min-h-5 h-5 accent-brand"
          />
          Es una empresa
        </label>
        {d.esEmpresa && (
          <>
            <Input
              label="Nombre de la empresa"
              value={d.empresaNombre}
              onChange={(e) => cambiar({ empresaNombre: e.target.value })}
              error={errores.empresaNombre}
            />
            <Input
              label="CIF / SIRET"
              value={d.empresaCif}
              onChange={(e) => cambiar({ empresaCif: e.target.value })}
              error={errores.empresaCif}
              autoCapitalize="characters"
            />
          </>
        )}
      </div>
      <button
        type="button"
        onClick={pulsar}
        disabled={guardar.isPending}
        className={`mt-3 ${CLASE_PRINCIPAL}`}
      >
        <Save size={18} />
        {guardar.isPending ? 'Guardando…' : 'Guardar cliente y seguir'}
      </button>
      <button
        type="button"
        onClick={onCancelar}
        className="mt-1 w-full min-h-12 text-sm text-gray-600 underline"
      >
        Elegir un cliente que ya existe
      </button>
    </div>
  );
}
