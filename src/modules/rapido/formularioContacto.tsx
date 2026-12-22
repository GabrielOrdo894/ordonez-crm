import { useState } from 'react';
import { AlertTriangle } from 'lucide-react';
import { Input } from '../../components/ui/Input';
import { TelefonoInput } from '../../components/ui/TelefonoInput';
import { MapsAutocomplete, type LugarSeleccionado } from '../google/MapsAutocomplete';
import { buscarClienteRepetido, type ClienteRepetido } from '../clientes/clienteRepetido';
import type { CatalogosVisitas } from '../visitas/catalogos';
import { zonaDefault } from '../visitas/datosVisita';
import { SelectorNativo } from './piezas';

// Campos de contacto y dirección que comparten «Nueva visita» y «Cliente nuevo» en el móvil (2026-12-22).

export type DatosContacto = {
  nombre: string;
  apellidos: string;
  telefono: string;
  email: string;
  idioma: string;
};
export type DatosDireccion = {
  direccion: string;
  direccion_extra: string;
  pais: string;
  zona: string;
};

/** Letra de 16 px y 48 px de alto en todos los campos: cómodo de tocar y sin zoom automático en iPhone. */
export const CLASE_CAMPOS =
  'flex flex-col gap-3 bg-white rounded-[18px] px-4 py-4 [&_input]:text-base [&_input]:min-h-12 [&_textarea]:text-base [&_[role=combobox]]:min-h-12';

export function CamposContacto({
  datos,
  errores,
  onCambio,
  onUsarExistente,
}: {
  datos: DatosContacto;
  errores: Partial<Record<keyof DatosContacto, string>>;
  onCambio: (c: Partial<DatosContacto>) => void;
  /** Si el teléfono o email ya es de un cliente; sin esta función no se comprueba. */
  onUsarExistente?: (id: string) => void;
}) {
  const [repetido, setRepetido] = useState<ClienteRepetido | null>(null);
  const comprobar = async () => {
    if (!onUsarExistente || !navigator.onLine) return;
    try {
      setRepetido(await buscarClienteRepetido(datos.telefono, datos.email));
    } catch {
      setRepetido(null); // es solo una ayuda: si falla, se sigue con el alta
    }
  };
  return (
    <>
      <Input
        label="Nombre"
        value={datos.nombre}
        onChange={(e) => onCambio({ nombre: e.target.value })}
        error={errores.nombre}
        autoCapitalize="words"
        enterKeyHint="next"
      />
      <Input
        label="Apellidos"
        value={datos.apellidos}
        onChange={(e) => onCambio({ apellidos: e.target.value })}
        error={errores.apellidos}
        autoCapitalize="words"
        enterKeyHint="next"
      />
      <TelefonoInput
        value={datos.telefono}
        onChange={(telefono) => onCambio({ telefono })}
        error={errores.telefono}
        onBlur={comprobar}
      />
      <Input
        label="Email"
        type="email"
        inputMode="email"
        autoCapitalize="none"
        autoCorrect="off"
        spellCheck={false}
        value={datos.email}
        onChange={(e) => onCambio({ email: e.target.value })}
        onBlur={comprobar}
        error={errores.email}
      />
      {repetido && onUsarExistente && (
        <div
          className="rounded-[14px] bg-amber-50 text-amber-900 text-[13px] px-3 py-2.5"
          role="status"
        >
          <p className="flex gap-2">
            <AlertTriangle size={16} className="shrink-0 mt-0.5" aria-hidden="true" />
            Ya existe: {repetido.nombre} ({repetido.totalObras}{' '}
            {repetido.totalObras === 1 ? 'registro' : 'registros'}).
          </p>
          <button
            type="button"
            onClick={() => onUsarExistente(repetido.id)}
            className="mt-1 min-h-11 font-semibold underline"
          >
            Usar ese cliente
          </button>
        </div>
      )}
      <Opciones
        etiqueta="Idioma del cliente"
        valor={datos.idioma}
        opciones={['Español', 'Français']}
        onCambio={(idioma) => onCambio({ idioma })}
      />
    </>
  );
}

export function CamposDireccion({
  datos,
  errores,
  catalogos,
  onLugar,
  onCambio,
}: {
  datos: DatosDireccion;
  errores: Partial<Record<keyof DatosDireccion, string>>;
  catalogos: CatalogosVisitas;
  onLugar: (l: LugarSeleccionado) => void;
  onCambio: (c: Partial<DatosDireccion> & { lat?: null; lng?: null }) => void;
}) {
  const zonas =
    datos.pais === 'España' ? catalogos.zonasEs : datos.pais === 'Francia' ? catalogos.zonasFr : [];
  return (
    <>
      <MapsAutocomplete
        label="Dirección de la obra"
        value={datos.direccion}
        onChange={(direccion) => onCambio({ direccion })}
        onSelect={onLugar}
        error={errores.direccion}
      />
      <Input
        label="Piso, puerta, código (opcional)"
        value={datos.direccion_extra}
        onChange={(e) => onCambio({ direccion_extra: e.target.value })}
      />
      <Opciones
        etiqueta="País de la obra"
        valor={datos.pais}
        opciones={['España', 'Francia']}
        onCambio={(pais) => onCambio({ pais, zona: zonaDefault(pais) })}
      />
      <SelectorNativo
        label="Zona"
        value={datos.zona}
        onChange={(zona) => onCambio({ zona })}
        options={[...new Set([datos.zona, ...zonas])]
          .filter(Boolean)
          .map((z) => ({ value: z, label: z }))}
      />
    </>
  );
}

/** Dos o tres opciones a la vista, sin desplegable. */
export function Opciones({
  etiqueta,
  valor,
  opciones,
  onCambio,
}: {
  etiqueta: string;
  valor: string;
  opciones: string[];
  onCambio: (v: string) => void;
}) {
  return (
    <fieldset>
      <legend className="text-xs font-semibold uppercase tracking-wide text-gray-500 mb-1">
        {etiqueta}
      </legend>
      <div className="flex gap-1.5">
        {opciones.map((o) => (
          <button
            key={o}
            type="button"
            aria-pressed={valor === o}
            onClick={() => onCambio(o)}
            className={`flex-1 h-12 rounded-[12px] text-sm font-medium transition-colors ${
              valor === o ? 'bg-brand-dark text-white' : 'bg-[#f4f4f2] text-gray-700'
            }`}
          >
            {o}
          </button>
        ))}
      </div>
    </fieldset>
  );
}
