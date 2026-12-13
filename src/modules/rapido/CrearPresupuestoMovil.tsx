import { useMemo, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { ChevronRight, Copy, Minus, Pencil, Plus, Save, Trash2 } from 'lucide-react';
import { useAuth } from '../../hooks/useAuth';
import { useToast } from '../../hooks/useToast';
import { hoyLocalIso, sumarDiasIso, fechaVisitaCorta } from '../../lib/fechas';
import { ImporteInput } from '../../components/ui/ImporteInput';
import { Textarea } from '../../components/ui/Textarea';
import { Input } from '../../components/ui/Input';
import {
  formatearPrecio,
  getTiposServicio,
  lineaVacia,
  UNIDADES,
  validarLineas,
  type Linea,
} from '../finanzas/lineas';
import { etiquetaCortaIva, tiposIvaPorPais } from '../finanzas/iva';
import { invalidarPresupuesto } from '../finanzas/presupuestos/versionesAcciones';
import type { Cliente } from '../clientes/types';
import { encolar, esErrorDeRed, mensajeError, type EnvioPresupuesto } from './colaOffline';
import { enviarPresupuesto } from './envios';
import { useCatalogoLineas } from './datosMovil';
import { Avatar, CampoBusqueda } from './ClientesMovil';
import {
  borradorNuevo,
  cambiarCantidad,
  construirNuevoPresupuesto,
  duplicarLinea,
  filtrarClientes,
  idiomaCorto,
  lineaDesdeCatalogo,
  quitarLinea,
  recalcular,
  totalesBorrador,
  type BorradorMovil,
} from './presupuestoMovil';
import { FilaDeslizable, HojaInferior, Pila, TituloVista } from './ui';
import { retraso } from './movil';

// Creador de presupuestos para el móvil (propuesta 8, 2026-12-13). Tres pasos: cliente → partidas →
// revisar. Las partidas salen del catálogo (lineas_catalogo) o se escriben a mano; deslizar una partida
// a la izquierda la quita y a la derecha la duplica. Guarda un Borrador con las mismas reglas que el CRM
// (insertarPresupuestoNuevo + versión V1 + entrada en el registro, en envios.ts); sin cobertura se queda
// en la cola del móvil. Nunca genera enlace de Documenso ni envía nada al cliente.

export type PasoCreador = 1 | 2 | 3;

type Props = {
  clientes: Cliente[];
  borrador: BorradorMovil | null;
  onBorrador: (b: BorradorMovil | null) => void;
  paso: PasoCreador;
  onPaso: (p: PasoCreador) => void;
  onGuardado: (clienteId: string) => void;
};

export function CrearPresupuestoMovil({
  clientes,
  borrador,
  onBorrador,
  paso,
  onPaso,
  onGuardado,
}: Props) {
  if (paso === 1 || !borrador) {
    return (
      <PasoCliente
        clientes={clientes}
        onElegir={(c) => {
          onBorrador(borradorNuevo(c));
          onPaso(2);
        }}
      />
    );
  }
  if (paso === 2) return <PasoPartidas borrador={borrador} onBorrador={onBorrador} />;
  return (
    <PasoRevisar
      borrador={borrador}
      onGuardado={onGuardado}
      onBorrador={onBorrador}
      onPaso={onPaso}
    />
  );
}

// ---- Paso 1: cliente ---------------------------------------------------------------------------

function PasoCliente({
  clientes,
  onElegir,
}: {
  clientes: Cliente[];
  onElegir: (c: Cliente) => void;
}) {
  const [consulta, setConsulta] = useState('');
  const visibles = useMemo(
    () => filtrarClientes(clientes, consulta).slice(0, 40).reverse(),
    [clientes, consulta],
  );
  return (
    <Pila>
      <TituloVista antetitulo="Nuevo presupuesto · paso 1 de 3" titulo="¿Para quién?" />
      {visibles.length === 0 && (
        <p className="text-[13px] text-gray-500 text-center py-6">Ningún cliente coincide</p>
      )}
      {visibles.map((c, i) => (
        <button
          key={c.id}
          type="button"
          onClick={() => onElegir(c)}
          className="mb-2 flex items-center gap-3 bg-white rounded-[16px] px-3.5 py-3 min-h-[66px] text-left rp-entra"
          style={retraso(visibles.length - 1 - i)}
        >
          <Avatar nombre={`${c.nombre} ${c.apellidos}`} />
          <span className="flex-1 min-w-0">
            <b className="block text-sm font-semibold text-gray-900 truncate">
              {c.nombre} {c.apellidos}
            </b>
            <span className="block text-xs text-gray-600 truncate">
              {[c.zona, c.pais === 'Francia' ? 'devis FR' : 'presupuesto ES']
                .filter(Boolean)
                .join(' · ')}
            </span>
          </span>
          <ChevronRight size={18} className="text-gray-400 shrink-0" />
        </button>
      ))}
      <CampoBusqueda valor={consulta} onCambio={setConsulta} placeholder="Buscar cliente" />
    </Pila>
  );
}

// ---- Paso 2: partidas --------------------------------------------------------------------------

type Edicion = { indice: number | null; linea: Linea };

function PasoPartidas({
  borrador,
  onBorrador,
}: {
  borrador: BorradorMovil;
  onBorrador: (b: BorradorMovil) => void;
}) {
  const catalogo = useCatalogoLineas();
  const [busqueda, setBusqueda] = useState('');
  const [edicion, setEdicion] = useState<Edicion | null>(null);
  const idioma = idiomaCorto(borrador);
  const totales = totalesBorrador(borrador);
  const tiposIva = tiposIvaPorPais(borrador.cliente.pais).filter((t) => t.value !== 'EXENTO');
  const lineas = borrador.lineas;
  const cambiar = (nuevas: Linea[]) => onBorrador({ ...borrador, lineas: nuevas });

  const sugerencias = useMemo(() => {
    const q = busqueda.trim().toLowerCase();
    return catalogo
      .filter((c) => !c.idioma || c.idioma === idioma)
      .filter(
        (c) =>
          !q ||
          `${c.referencia ?? ''} ${c.designacion} ${c.descripcion ?? ''}`.toLowerCase().includes(q),
      )
      .slice(0, 30);
  }, [catalogo, busqueda, idioma]);

  return (
    <Pila>
      <TituloVista antetitulo={`Paso 2 de 3 · ${borrador.cliente.nombre}`} titulo="Partidas" />
      <label className="block mb-2 rp-entra">
        <span className="block text-xs text-gray-600 mb-1 px-1.5">Título del presupuesto</span>
        <input
          type="text"
          value={borrador.titulo}
          onChange={(e) => onBorrador({ ...borrador, titulo: e.target.value })}
          placeholder={idioma === 'fr' ? 'Ex. Rénovation salle de bain' : 'Ej. Reforma de baño'}
          className="w-full h-[50px] rounded-[14px] border border-gray-200 bg-white px-3 text-base focus:border-brand focus:outline-none"
        />
      </label>
      {tiposIva.length > 1 ? (
        <div className="flex gap-1.5 mb-2" role="group" aria-label="Tipo de IVA">
          {tiposIva.map((t) => (
            <button
              key={t.value}
              type="button"
              aria-pressed={borrador.tipoIva === t.value}
              onClick={() =>
                onBorrador({ ...borrador, tipoIva: t.value, lineas: recalcular(lineas, t.value) })
              }
              className={`flex-1 h-10 rounded-[12px] text-[13px] font-medium transition-colors ${
                borrador.tipoIva === t.value ? 'bg-brand-dark text-white' : 'bg-white text-gray-700'
              }`}
            >
              {etiquetaCortaIva(t.value)}
            </button>
          ))}
        </div>
      ) : (
        <p className="text-[11px] text-gray-400 text-center mb-2">
          {etiquetaCortaIva(borrador.tipoIva)} — en España siempre el 21 %
        </p>
      )}
      {lineas.length > 0 ? (
        <p className="text-[11px] text-gray-400 text-center mb-2">
          Desliza una partida ← para quitarla · → para duplicarla · tócala para editarla
        </p>
      ) : (
        <p className="text-[13px] text-gray-500 text-center mb-2 py-3">
          Elige partidas del catálogo abajo o crea una partida libre.
        </p>
      )}
      {lineas.map((l, i) => (
        <div key={i} className="mb-2 rp-entra" style={retraso(i)}>
          <FilaDeslizable
            derecha={{
              etiqueta: 'Duplicar',
              icono: Copy,
              color: '#1a5c38',
              accion: () => cambiar(duplicarLinea(lineas, i)),
            }}
            izquierda={{
              etiqueta: 'Quitar',
              icono: Trash2,
              color: '#a43d35',
              accion: () => cambiar(quitarLinea(lineas, i)),
            }}
            onTocar={() => setEdicion({ indice: i, linea: l })}
            etiqueta={`Editar partida ${l.referencia || i + 1}`}
          >
            <div className="px-3.5 py-3">
              <span
                className={`text-[11px] font-semibold ${validarLineas([l]) ? 'text-red-700' : 'text-brand'}`}
              >
                {[
                  l.referencia || 'Sin referencia',
                  l.tipo_servicio !== '—' ? l.tipo_servicio : 'sin tipo de servicio',
                ].join(' · ')}
              </span>
              <p className="text-sm font-medium leading-snug text-gray-900">
                {l.designacion || 'Sin designación'}
              </p>
              <div className="flex justify-between items-center mt-2">
                <div className="flex items-center bg-[#f4f4f2] rounded-[12px]">
                  <button
                    type="button"
                    aria-label="Menos"
                    onClick={() => cambiar(cambiarCantidad(lineas, i, -1, borrador.tipoIva))}
                    className="w-11 h-10 grid place-items-center text-brand"
                  >
                    <Minus size={16} />
                  </button>
                  <span className="min-w-14 text-center font-semibold text-[13px] tabular-nums">
                    {String(l.cantidad).replace('.', ',')} {l.unidad}
                  </span>
                  <button
                    type="button"
                    aria-label="Más"
                    onClick={() => cambiar(cambiarCantidad(lineas, i, 1, borrador.tipoIva))}
                    className="w-11 h-10 grid place-items-center text-brand"
                  >
                    <Plus size={16} />
                  </button>
                </div>
                <b className="tabular-nums text-sm">{formatearPrecio(l.total_sin_iva)}</b>
              </div>
            </div>
          </FilaDeslizable>
        </div>
      ))}
      <div className="bg-brand-dark text-white rounded-[18px] px-4 py-3.5 mt-1">
        <div className="flex justify-between text-[13px] text-white/75 py-0.5">
          <span>Base</span>
          <span className="tabular-nums">{formatearPrecio(totales.base)}</span>
        </div>
        <div className="flex justify-between text-[13px] text-white/75 py-0.5">
          <span>{etiquetaCortaIva(borrador.tipoIva)}</span>
          <span className="tabular-nums">{formatearPrecio(totales.iva)}</span>
        </div>
        <div className="flex justify-between text-2xl font-semibold pt-1.5">
          <span>Total</span>
          <span className="tabular-nums">{formatearPrecio(totales.total)}</span>
        </div>
      </div>
      <div className="flex gap-1.5 overflow-x-auto -mx-3.5 px-3.5 mt-2 rp-sin-barra">
        <button
          type="button"
          onClick={() =>
            setEdicion({
              indice: null,
              linea: lineaVacia(),
            })
          }
          className="shrink-0 h-10 px-3 rounded-[12px] bg-brand text-white text-xs font-medium flex items-center gap-1"
        >
          <Pencil size={14} />
          Partida libre
        </button>
        {sugerencias.map((c) => (
          <button
            key={c.id}
            type="button"
            onClick={() => cambiar([...lineas, lineaDesdeCatalogo(c, borrador.tipoIva)])}
            className="shrink-0 h-10 px-3 rounded-[12px] bg-white text-xs font-medium flex items-center gap-1 max-w-[70vw]"
            title={c.designacion}
          >
            <Plus size={14} className="text-brand shrink-0" />
            <span className="truncate">
              {c.referencia ? `${c.referencia} · ` : ''}
              {c.designacion}
            </span>
            <span className="tabular-nums text-gray-500 shrink-0">
              · {formatearPrecio(Number(c.precio_unit ?? 0))}/{c.unidad ?? 'ud'}
            </span>
          </button>
        ))}
      </div>
      <CampoBusqueda
        valor={busqueda}
        onCambio={setBusqueda}
        placeholder="Buscar partida del catálogo"
        icono={<Plus size={18} />}
      />
      {edicion && (
        <HojaPartida
          edicion={edicion}
          idioma={idioma}
          onCerrar={() => setEdicion(null)}
          onGuardar={(l) => {
            const calculada = recalcular([l], borrador.tipoIva)[0];
            cambiar(
              edicion.indice === null
                ? [...lineas, calculada]
                : lineas.map((x, j) => (j === edicion.indice ? calculada : x)),
            );
            setEdicion(null);
          }}
          onDuplicar={
            edicion.indice === null
              ? undefined
              : () => {
                  cambiar(duplicarLinea(lineas, edicion.indice!));
                  setEdicion(null);
                }
          }
          onQuitar={
            edicion.indice === null
              ? undefined
              : () => {
                  cambiar(quitarLinea(lineas, edicion.indice!));
                  setEdicion(null);
                }
          }
        />
      )}
    </Pila>
  );
}

function HojaPartida({
  edicion,
  idioma,
  onCerrar,
  onGuardar,
  onDuplicar,
  onQuitar,
}: {
  edicion: Edicion;
  idioma: 'es' | 'fr';
  onCerrar: () => void;
  onGuardar: (l: Linea) => void;
  onDuplicar?: () => void;
  onQuitar?: () => void;
}) {
  const [l, setL] = useState<Linea>(edicion.linea);
  const [error, setError] = useState<string | null>(null);
  const tipos = getTiposServicio(idioma).filter((t) => t !== '—');
  const guardar = () => {
    const mensaje = validarLineas([l]);
    if (mensaje) {
      setError(mensaje.replace('Línea 1: ', ''));
      return;
    }
    if (l.cantidad <= 0) {
      setError('La cantidad tiene que ser mayor que 0');
      return;
    }
    onGuardar(l);
  };
  return (
    <HojaInferior
      titulo={edicion.indice === null ? 'Partida nueva' : 'Editar partida'}
      onCerrar={onCerrar}
    >
      <div className="flex flex-col gap-3 pb-2">
        <Textarea
          label="Designación"
          required
          rows={2}
          value={l.designacion}
          onChange={(e) => setL({ ...l, designacion: e.target.value })}
          error={error && !l.designacion.trim() ? 'Falta la designación' : undefined}
          className="text-base"
        />
        <div className="grid grid-cols-2 gap-2">
          <Input
            label="Referencia"
            value={l.referencia}
            onChange={(e) => setL({ ...l, referencia: e.target.value.toUpperCase() })}
            error={error && !l.referencia.trim() ? 'Falta' : undefined}
            className="text-base h-12"
            autoCapitalize="characters"
          />
          <SelectorNativo
            label="Unidad"
            value={l.unidad}
            onChange={(v) => setL({ ...l, unidad: v })}
            options={UNIDADES.map((u) => ({ value: u, label: u }))}
          />
        </div>
        <SelectorNativo
          label="Tipo de servicio"
          value={l.tipo_servicio}
          onChange={(v) => setL({ ...l, tipo_servicio: v })}
          options={[
            { value: '—', label: 'Elige el tipo…' },
            ...tipos.map((t) => ({ value: t, label: t })),
          ]}
          error={error && l.tipo_servicio === '—' ? 'Falta el tipo de servicio' : undefined}
        />
        <div className="grid grid-cols-2 gap-2">
          <ImporteInput
            label="Cantidad"
            value={l.cantidad}
            onChange={(v) => setL({ ...l, cantidad: v })}
            className="text-base h-12"
          />
          <ImporteInput
            label="Precio unitario (€)"
            value={l.precio_unit}
            onChange={(v) => setL({ ...l, precio_unit: v })}
            className="text-base h-12"
          />
        </div>
        <Textarea
          label="Descripción (opcional)"
          rows={2}
          value={l.descripcion}
          onChange={(e) => setL({ ...l, descripcion: e.target.value })}
          className="text-base"
        />
        <p className="text-sm text-gray-700 flex justify-between">
          <span>Importe sin IVA</span>
          <b className="tabular-nums">
            {formatearPrecio(Math.round(l.cantidad * l.precio_unit * 100) / 100)}
          </b>
        </p>
        {error && <p className="text-xs text-red-600">{error}</p>}
        <button
          type="button"
          onClick={guardar}
          className="min-h-[52px] rounded-[16px] bg-brand text-white font-semibold text-[15px]"
        >
          {edicion.indice === null ? 'Añadir partida' : 'Guardar partida'}
        </button>
        {(onDuplicar || onQuitar) && (
          <div className="grid grid-cols-2 gap-2">
            {onDuplicar && (
              <button
                type="button"
                onClick={onDuplicar}
                className="h-12 rounded-[14px] bg-[#f4f4f2] text-gray-800 text-sm font-medium flex items-center justify-center gap-1.5"
              >
                <Copy size={16} /> Duplicar
              </button>
            )}
            {onQuitar && (
              <button
                type="button"
                onClick={onQuitar}
                className="h-12 rounded-[14px] bg-red-50 text-red-700 text-sm font-medium flex items-center justify-center gap-1.5"
              >
                <Trash2 size={16} /> Quitar
              </button>
            )}
          </div>
        )}
      </div>
    </HojaInferior>
  );
}

/** En el móvil, el desplegable del sistema (ruleta en iOS, lista en Android) en vez del listbox de
 * escritorio, que dentro de la hoja inferior quedaría recortado. */
function SelectorNativo({
  label,
  value,
  onChange,
  options,
  error,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  options: { value: string; label: string }[];
  error?: string;
}) {
  return (
    <label className="block">
      <span className="block text-xs font-semibold uppercase tracking-wide text-gray-500 mb-1">
        {label}
      </span>
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className={`w-full h-12 border rounded-sm px-2.5 text-base bg-white focus:border-brand focus:outline-none ${error ? 'border-red-400' : 'border-gray-200'}`}
      >
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
      {error && <span className="block text-xs text-red-600 mt-1">{error}</span>}
    </label>
  );
}

// ---- Paso 3: revisar y guardar -----------------------------------------------------------------

function PasoRevisar({
  borrador,
  onGuardado,
  onBorrador,
  onPaso,
}: {
  borrador: BorradorMovil;
  onGuardado: (clienteId: string) => void;
  onBorrador: (b: BorradorMovil | null) => void;
  onPaso: (p: PasoCreador) => void;
}) {
  const { user } = useAuth();
  const toast = useToast();
  const queryClient = useQueryClient();
  const hoy = hoyLocalIso();
  const totales = totalesBorrador(borrador);
  const esFr = borrador.cliente.idioma === 'Français';
  const autor = (user?.user_metadata?.nombre as string) || user?.email || 'Sistema';

  const guardar = useMutation({
    networkMode: 'always',
    mutationFn: async () => {
      const envio: EnvioPresupuesto = {
        tipo: 'presupuesto',
        idPresupuesto: crypto.randomUUID(),
        autor,
        etiqueta: [borrador.cliente.nombre, borrador.titulo.trim()].filter(Boolean).join(' · '),
        nuevo: construirNuevoPresupuesto(borrador, hoy),
      };
      try {
        if (!navigator.onLine) throw new TypeError('Failed to fetch');
        return { enCola: false as const, resultado: await enviarPresupuesto(envio) };
      } catch (err) {
        if (!esErrorDeRed(err)) throw err;
        await encolar(envio);
        return { enCola: true as const, resultado: null };
      }
    },
    onSuccess: ({ enCola, resultado }) => {
      const clienteId = borrador.cliente.clienteId;
      if (enCola || !resultado) {
        toast.success(
          'Sin conexión — el presupuesto se guardó en el móvil y se creará solo al volver la cobertura',
        );
      } else {
        queryClient.invalidateQueries({ queryKey: ['presupuestos'] });
        invalidarPresupuesto(queryClient, resultado.id);
        toast.success(
          `Presupuesto ${resultado.numero ?? ''} guardado como borrador — revísalo en el CRM antes de enviarlo`,
        );
        resultado.avisos.forEach((a) => toast.warning(a));
      }
      onBorrador(null);
      onPaso(1);
      onGuardado(clienteId);
    },
    onError: (err) => toast.error(mensajeError(err)),
  });

  return (
    <Pila>
      <TituloVista antetitulo="Paso 3 de 3" titulo="Revisar" />
      <div className="bg-white rounded-[16px] p-3.5 text-[12px] rp-entra">
        <div className="flex justify-between items-baseline border-b-2 border-brand pb-1.5 mb-1.5 gap-2">
          <b className="text-[13px]">{esFr ? 'DEVIS' : 'PRESUPUESTO'} · borrador</b>
          <span className="text-gray-600 text-right">
            {fechaVisitaCorta(hoy)} · válido hasta {fechaVisitaCorta(sumarDiasIso(hoy, 15))}
          </span>
        </div>
        {borrador.titulo.trim() && <b className="block text-[13px]">{borrador.titulo.trim()}</b>}
        <p className="my-1 text-gray-700">
          {borrador.cliente.nombre}
          {borrador.cliente.direccion ? ` · ${borrador.cliente.direccion}` : ''}
        </p>
        {borrador.lineas.map((l, i) => (
          <div key={i} className="flex justify-between gap-2 py-1 border-b border-gray-100">
            <span>
              <b>{l.referencia}</b> {l.designacion} · {l.tipo_servicio} ·{' '}
              {String(l.cantidad).replace('.', ',')} {l.unidad}
            </span>
            <span className="tabular-nums shrink-0">{formatearPrecio(l.total_sin_iva)}</span>
          </div>
        ))}
        <div className="flex justify-between gap-2 py-1 border-b border-gray-100">
          <span>Base</span>
          <span className="tabular-nums">{formatearPrecio(totales.base)}</span>
        </div>
        <div className="flex justify-between gap-2 py-1 border-b border-gray-100">
          <span>{etiquetaCortaIva(borrador.tipoIva)}</span>
          <span className="tabular-nums">{formatearPrecio(totales.iva)}</span>
        </div>
        <div className="flex justify-between gap-2 pt-1.5 text-[14px]">
          <b>Total</b>
          <b className="tabular-nums">{formatearPrecio(totales.total)}</b>
        </div>
      </div>
      <p className="text-[11px] text-gray-500 text-center mt-2 px-4">
        El número lo asigna el CRM al guardar. Queda en Borrador, sin enlace de firma y sin enviar
        nada al cliente.
      </p>
      <button
        type="button"
        onClick={() => guardar.mutate()}
        disabled={guardar.isPending}
        className="mt-3 min-h-[52px] rounded-[16px] bg-brand text-white font-semibold text-[15px] flex items-center justify-center gap-2 disabled:opacity-60"
      >
        <Save size={18} />
        {guardar.isPending ? 'Guardando…' : 'Guardar borrador'}
      </button>
    </Pila>
  );
}
