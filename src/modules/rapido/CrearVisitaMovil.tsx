import { useMemo, useRef, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, ChevronRight, ImagePlus, Send, UserPlus, X } from 'lucide-react';
import { useAuth } from '../../hooks/useAuth';
import { useConfirmar } from '../../hooks/useConfirm';
import { useToast } from '../../hooks/useToast';
import { Input } from '../../components/ui/Input';
import { Textarea } from '../../components/ui/Textarea';
import { enfocarPrimerError } from '../../lib/enfocarError';
import { fechaVisitaLarga, hoyLocalIso } from '../../lib/fechas';
import { minutosEntre, sumarMinutos } from '../../lib/horas';
import { CalendarPicker } from '../google/CalendarPicker';
import { ETIQUETA_ORIGEN_POTENCIAL, type Cliente } from '../clientes/types';
import { usePotencialesCliente } from '../clientes/usePotencialesCliente';
import {
  avisoContactoIncompleto,
  conHoraInicio,
  conLugar,
  construirVisita,
  CONTACTOS_VISITA,
  estadoFiscal,
  type DatosVisita,
} from '../visitas/datosVisita';
import { subirFotoPrevia } from '../visitas/fotosPrevias';
import { DURACIONES_MIN, esSabado, etiquetaDuracion, OTRO_HORARIO } from '../visitas/horarioVisita';
import { registrarVisita } from '../visitas/registrarVisita';
import { useCatalogosVisitas } from '../visitas/useCatalogosVisitas';
import {
  erroresDePaso,
  potencialCompleto,
  primerPasoConErrores,
  visitaDeCliente,
  visitaDePotencial,
  visitaNueva,
  visitasSolapadas,
  type BorradorVisita,
  type PasoVisita,
} from './borradorVisita';
import { Avatar, CampoBusqueda } from './ClientesMovil';
import { esErrorDeRed, mensajeError } from './colaOffline';
import { claveClienteDeVisita } from './datosMovil';
import { CamposContacto, CamposDireccion, CLASE_CAMPOS } from './formularioContacto';
import { retraso } from './movil';
import { CLASE_PRINCIPAL, SelectorNativo } from './piezas';
import { filtrarClientes, normalizarTexto } from './presupuestoMovil';
import { Pila, TituloVista } from './ui';

// Nueva visita en el móvil (2026-12-22): quién → obra → cuándo. Valida y guarda con las mismas funciones
// que VisitaForm (datosVisita.ts, registrarVisita.ts): Calendar, aviso al equipo y confirmación al
// cliente. Solo se guarda con cobertura; lo escrito se conserva en el teléfono (ver borradorVisita.ts).

export type CambiarBorradorVisita = (
  f: (b: BorradorVisita | null) => BorradorVisita | null,
) => void;

type Props = {
  clientes: Cliente[];
  borrador: BorradorVisita | null;
  onBorrador: CambiarBorradorVisita;
  paso: PasoVisita;
  onPaso: (p: PasoVisita) => void;
  /** Se ha intentado avanzar: se marcan en rojo los campos que faltan. */
  intento: boolean;
  onIntento: () => void;
  onGuardada: (clienteId: string) => void;
};

export function CrearVisitaMovil(props: Props) {
  const { borrador, onBorrador, onPaso, clientes } = props;
  const confirmar = useConfirmar();
  if (!borrador) {
    return (
      <ElegirQuien
        clientes={clientes}
        onElegir={(b, completo) => {
          onBorrador(() => b);
          onPaso(completo ? 2 : 1);
        }}
      />
    );
  }
  const descartar = async () => {
    const si = await confirmar({
      titulo: 'Descartar esta visita',
      mensaje: 'Se borra lo que has escrito y se empieza de nuevo. ¿Descartarla?',
      textoConfirmar: 'Descartar',
      textoCancelar: 'Seguir',
    });
    if (!si) return;
    onBorrador(() => null);
    onPaso(1);
  };
  return <Pasos {...props} borrador={borrador} onDescartar={descartar} />;
}

// ---- Quién -------------------------------------------------------------------------------------

function ElegirQuien({
  clientes,
  onElegir,
}: {
  clientes: Cliente[];
  onElegir: (b: BorradorVisita, completo: boolean) => void;
}) {
  const [consulta, setConsulta] = useState('');
  const potenciales = usePotencialesCliente(clientes);
  const visibles = useMemo(
    () => filtrarClientes(clientes, consulta).slice(0, 30).reverse(),
    [clientes, consulta],
  );
  const solicitudes = useMemo(() => {
    const palabras = normalizarTexto(consulta).split(/\s+/).filter(Boolean);
    return potenciales
      .filter((p) => {
        const texto = normalizarTexto(
          [p.nombre, p.telefono, p.email, p.detalle].filter(Boolean).join(' '),
        );
        return palabras.every((x) => texto.includes(x));
      })
      .slice(0, 8)
      .reverse();
  }, [potenciales, consulta]);
  const completo = (b: BorradorVisita) =>
    Object.keys(erroresDePaso(b, 1)).length === 0 && !!b.datos.telefono && !!b.datos.email;

  return (
    <Pila>
      <TituloVista antetitulo="Nueva visita · paso 1 de 3" titulo="¿Para quién?" />
      {visibles.length > 0 && (
        <h2 className="text-xs font-semibold text-gray-600 px-1.5 mb-1.5">Clientes</h2>
      )}
      {visibles.map((c, i) => (
        <FilaPersona
          key={c.id}
          nombre={`${c.nombre} ${c.apellidos}`}
          detalle={[c.zona, c.visitas[0]?.tipo].filter(Boolean).join(' · ')}
          orden={visibles.length - 1 - i}
          onTocar={() => {
            const b = visitaDeCliente(c);
            onElegir(b, completo(b));
          }}
        />
      ))}
      {solicitudes.length > 0 && (
        <h2 className="text-xs font-semibold text-gray-600 px-1.5 mt-2 mb-1.5">
          Solicitudes sin visita
        </h2>
      )}
      {solicitudes.map((p, i) => (
        <FilaPersona
          key={`${p.origen}-${p.id}`}
          nombre={p.nombre || p.telefono || p.email || 'Sin nombre'}
          detalle={p.detalle || ETIQUETA_ORIGEN_POTENCIAL[p.origen]}
          orden={i}
          onTocar={() => {
            const b = visitaDePotencial(p);
            onElegir(b, potencialCompleto(p) && completo(b));
          }}
        />
      ))}
      {visibles.length === 0 && solicitudes.length === 0 && (
        <p className="text-[13px] text-gray-500 text-center py-6">Nadie coincide</p>
      )}
      <button
        type="button"
        onClick={() => onElegir(visitaNueva('nuevo'), false)}
        className={`mb-2 shrink-0 ${CLASE_PRINCIPAL}`}
      >
        <UserPlus size={18} /> Cliente nuevo
      </button>
      <CampoBusqueda
        valor={consulta}
        onCambio={setConsulta}
        placeholder="Nombre, teléfono o calle"
      />
    </Pila>
  );
}

function FilaPersona({
  nombre,
  detalle,
  orden,
  onTocar,
}: {
  nombre: string;
  detalle: string;
  orden: number;
  onTocar: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onTocar}
      className="mb-2 w-full flex items-center gap-3 bg-white rounded-[16px] px-3.5 py-3 min-h-[66px] text-left rp-entra"
      style={retraso(orden)}
    >
      <Avatar nombre={nombre} />
      <span className="flex-1 min-w-0">
        <b className="block text-sm font-semibold text-gray-900 truncate">{nombre}</b>
        <span className="block text-xs text-gray-600 truncate">{detalle}</span>
      </span>
      <ChevronRight size={18} className="text-gray-400 shrink-0" aria-hidden="true" />
    </button>
  );
}

// ---- Pasos -------------------------------------------------------------------------------------

const TITULOS: Record<PasoVisita, string> = { 1: 'Contacto', 2: 'La obra', 3: '¿Cuándo?' };

function Pasos({
  clientes,
  borrador,
  onBorrador,
  paso,
  onPaso,
  intento,
  onIntento,
  onGuardada,
  onDescartar,
}: Props & { borrador: BorradorVisita; onDescartar: () => void }) {
  const catalogos = useCatalogosVisitas();
  const { datos } = borrador;
  const errores = intento ? erroresDePaso(borrador, paso) : {};
  // Siempre a partir del último borrador: el buscador de direcciones guarda la función de cuando se montó.
  const cambiar = (c: Partial<DatosVisita>) =>
    onBorrador((b) => b && { ...b, datos: { ...b.datos, ...c } });

  return (
    <div className="w-full max-w-[480px] mx-auto px-3.5 pt-4 pb-32">
      <div className="flex justify-between items-start gap-2 px-1.5 mb-3">
        <div className="min-w-0">
          <p className="text-xs text-gray-600 truncate">
            Nueva visita · paso {paso} de 3{datos.nombre ? ` · ${datos.nombre}` : ''}
          </p>
          <h1 className="mt-0.5 text-[26px] leading-[1.1] font-semibold text-gray-900">
            {TITULOS[paso]}
          </h1>
        </div>
        <button
          type="button"
          onClick={onDescartar}
          className="shrink-0 min-h-11 px-1 text-xs text-gray-600 underline"
        >
          Descartar
        </button>
      </div>
      {paso === 1 && (
        <div className={CLASE_CAMPOS}>
          <CamposContacto
            datos={datos}
            errores={errores}
            onCambio={cambiar}
            onUsarExistente={
              borrador.origen === 'cliente'
                ? undefined
                : (id) => {
                    const c = clientes.find((x) => x.id === id);
                    if (!c) return;
                    onBorrador((b) => {
                      const nuevo = visitaDeCliente(c);
                      // Se conserva lo que ya se había escrito de la obra y la cita.
                      return b?.datos.direccion
                        ? {
                            ...b,
                            origen: 'cliente',
                            datos: {
                              ...b.datos,
                              nombre: c.nombre,
                              apellidos: c.apellidos,
                              telefono: c.telefono,
                              email: c.email ?? '',
                            },
                          }
                        : nuevo;
                    });
                  }
            }
          />
          <SelectorNativo
            label="Cómo ha contactado"
            value={datos.contacto}
            onChange={(contacto) => cambiar({ contacto })}
            options={CONTACTOS_VISITA.map((v) => ({ value: v, label: v }))}
          />
          {datos.contacto === 'Recomendación' && (
            <Input
              label="Recomendado por"
              value={datos.referido_por}
              onChange={(e) => cambiar({ referido_por: e.target.value })}
            />
          )}
        </div>
      )}
      {paso === 2 && (
        <div className={CLASE_CAMPOS}>
          <CamposDireccion
            datos={datos}
            errores={errores}
            catalogos={catalogos}
            onLugar={(l) =>
              onBorrador((b) => b && { ...b, datos: conLugar(b.datos, l, catalogos) })
            }
            onCambio={cambiar}
          />
          <p className="text-xs text-gray-600 -mt-1">{estadoFiscal(datos.pais)}</p>
          <SelectorNativo
            label="Tipo de reforma"
            value={datos.tipo}
            onChange={(tipo) => cambiar({ tipo })}
            options={[
              { value: '', label: 'Elige el tipo…' },
              ...catalogos.tiposReforma.map((t) => ({ value: t, label: t })),
            ]}
            error={errores.tipo}
          />
          <Textarea
            label="Qué hay que hacer (opcional)"
            rows={3}
            value={datos.descripcion}
            onChange={(e) => cambiar({ descripcion: e.target.value })}
          />
          <Fotos borrador={borrador} onBorrador={onBorrador} />
        </div>
      )}
      {paso === 3 && (
        <PasoCuando
          clientes={clientes}
          borrador={borrador}
          errores={errores}
          cambiar={cambiar}
          onBorrador={onBorrador}
          onPaso={onPaso}
          onIntento={onIntento}
          onGuardada={onGuardada}
        />
      )}
    </div>
  );
}

function Fotos({
  borrador,
  onBorrador,
}: {
  borrador: BorradorVisita;
  onBorrador: CambiarBorradorVisita;
}) {
  const toast = useToast();
  const [subiendo, setSubiendo] = useState(false);
  const subir = async (files: FileList | null) => {
    if (!files?.length) return;
    setSubiendo(true);
    for (const file of Array.from(files)) {
      try {
        const foto = await subirFotoPrevia(file);
        onBorrador((b) => b && { ...b, fotos: [...b.fotos, foto] });
      } catch (e) {
        toast.error(mensajeError(e));
      }
    }
    setSubiendo(false);
  };
  return (
    <div>
      <p className="text-xs font-semibold uppercase tracking-wide text-gray-500 mb-1">
        Fotos o PDF del cliente (opcional)
      </p>
      {borrador.fotos.map((f, i) => (
        <div
          key={f.path}
          className="flex items-center justify-between min-h-11 pl-3 mb-1 rounded-[12px] bg-[#f4f4f2] text-sm"
        >
          {/\.pdf$/i.test(f.path) ? 'Documento' : 'Foto'} {i + 1}
          <button
            type="button"
            aria-label={`Quitar el adjunto ${i + 1}`}
            onClick={() =>
              onBorrador((b) => b && { ...b, fotos: b.fotos.filter((x) => x.path !== f.path) })
            }
            className="w-11 h-11 grid place-items-center text-gray-600"
          >
            <X size={18} />
          </button>
        </div>
      ))}
      <label className="relative min-h-12 rounded-[12px] border border-dashed border-gray-300 flex items-center justify-center gap-2 text-sm text-gray-700 focus-within:border-brand">
        <ImagePlus size={18} className="text-brand" aria-hidden="true" />
        {subiendo ? 'Subiendo…' : 'Añadir fotos'}
        <input
          type="file"
          accept="image/*,application/pdf"
          multiple
          disabled={subiendo}
          onChange={(e) => {
            void subir(e.target.files);
            e.target.value = '';
          }}
          className="absolute inset-0 w-full h-full opacity-0"
        />
      </label>
    </div>
  );
}

function PasoCuando({
  clientes,
  borrador,
  errores,
  cambiar,
  onBorrador,
  onPaso,
  onIntento,
  onGuardada,
}: {
  clientes: Cliente[];
  borrador: BorradorVisita;
  errores: ReturnType<typeof erroresDePaso>;
  cambiar: (c: Partial<DatosVisita>) => void;
  onBorrador: CambiarBorradorVisita;
  onPaso: (p: PasoVisita) => void;
  onIntento: () => void;
  onGuardada: (clienteId: string) => void;
}) {
  const { user } = useAuth();
  const toast = useToast();
  const confirmar = useConfirmar();
  const queryClient = useQueryClient();
  const catalogos = useCatalogosVisitas();
  const raiz = useRef<HTMLDivElement>(null);
  const { datos } = borrador;
  const horas = esSabado(datos.fecha_visita) ? catalogos.horasSabado : catalogos.horasHabituales;
  const [otraHora, setOtraHora] = useState(!horas.includes(datos.hora_visita));
  const horaLibre = otraHora || !horas.includes(datos.hora_visita);
  const duracion = datos.hora_visita ? minutosEntre(datos.hora_visita, datos.hora_fin_visita) : 60;
  const duraciones = [...new Set([...DURACIONES_MIN, duracion])].sort((a, b) => a - b);
  const solapadas = useMemo(
    () =>
      visitasSolapadas(
        datos,
        clientes.flatMap((c) => c.visitas),
        borrador.id,
      ),
    [datos, clientes, borrador.id],
  );

  const guardar = useMutation({
    mutationFn: () =>
      registrarVisita({
        nueva: construirVisita(datos, borrador.fotos),
        autor: (user?.user_metadata?.nombre as string) || user?.email || 'Sistema',
        id: borrador.id,
      }),
    onSuccess: async ({ visita, avisos }) => {
      avisos.forEach((a) => toast.warning(a));
      toast.success('Visita registrada');
      onBorrador(() => null);
      onPaso(1);
      queryClient.invalidateQueries({ queryKey: ['solicitudes'] });
      await queryClient.invalidateQueries({ queryKey: ['visitas'] });
      onGuardada(claveClienteDeVisita(visita));
    },
    onError: (e) =>
      toast.error(
        esErrorDeRed(e)
          ? 'Se ha cortado la conexión. Vuelve a pulsar cuando tengas cobertura: no se duplicará'
          : mensajeError(e),
      ),
  });

  const pulsar = async () => {
    const conError = primerPasoConErrores(borrador);
    if (conError) {
      if (conError !== 3) onPaso(conError);
      onIntento();
      enfocarPrimerError(conError === 3 ? raiz.current : null);
      return;
    }
    if (!navigator.onLine) {
      toast.error('Sin conexión: la visita no se ha guardado. Lo escrito sigue en el móvil');
      return;
    }
    const incompleto = avisoContactoIncompleto(datos);
    if (
      incompleto &&
      !(await confirmar({
        ...incompleto,
        textoConfirmar: 'Guardar igualmente',
        textoCancelar: 'Cancelar',
        peligroso: false,
      }))
    )
      return;
    guardar.mutate();
  };

  return (
    <div ref={raiz}>
      <div className={CLASE_CAMPOS}>
        <CalendarPicker
          label="Fecha"
          value={datos.fecha_visita}
          onChange={(fecha_visita) => cambiar({ fecha_visita })}
          error={errores.fecha_visita}
          min={hoyLocalIso()}
        />
        <div className="grid grid-cols-2 gap-2">
          <SelectorNativo
            label="Hora"
            value={horaLibre ? OTRO_HORARIO : datos.hora_visita}
            onChange={(h) => {
              setOtraHora(h === OTRO_HORARIO);
              if (h !== OTRO_HORARIO)
                onBorrador((b) => b && { ...b, datos: conHoraInicio(b.datos, h) });
            }}
            options={[
              ...horas.map((h) => ({ value: h, label: h })),
              { value: OTRO_HORARIO, label: 'Otra hora…' },
            ]}
          />
          <SelectorNativo
            label="Duración"
            value={String(duracion)}
            onChange={(m) =>
              cambiar({ hora_fin_visita: sumarMinutos(datos.hora_visita || '12:00', Number(m)) })
            }
            options={duraciones.map((m) => ({ value: String(m), label: etiquetaDuracion(m) }))}
          />
        </div>
        {horaLibre && (
          <Input
            label="Hora exacta"
            type="time"
            value={datos.hora_visita}
            onChange={(e) =>
              onBorrador((b) => b && { ...b, datos: conHoraInicio(b.datos, e.target.value) })
            }
            error={errores.hora_visita}
          />
        )}
        <SelectorNativo
          label="Quién va"
          value={datos.empleado}
          onChange={(empleado) => cambiar({ empleado })}
          options={[
            { value: '', label: 'Elige quién va…' },
            ...catalogos.empleados.map((x) => ({ value: x, label: x })),
          ]}
          error={errores.empleado}
        />
        <Textarea
          label="Notas internas (opcional)"
          rows={2}
          value={datos.notas}
          onChange={(e) => cambiar({ notas: e.target.value })}
        />
      </div>
      {solapadas.length > 0 && (
        <p className="mt-2 flex gap-2 rounded-[14px] bg-amber-50 text-amber-900 text-[13px] px-3 py-2.5">
          <AlertTriangle size={16} className="shrink-0 mt-0.5" aria-hidden="true" />
          <span>
            A esa hora ya hay otra visita:{' '}
            {solapadas
              .map(
                (v) =>
                  `${v.nombre} ${v.apellidos} (${v.hora_visita?.slice(0, 5)}, ${v.empleado ?? '—'})`,
              )
              .join(', ')}
            .
          </span>
        </p>
      )}
      <div className="mt-2 bg-white rounded-[18px] px-4 py-3.5 text-[13px] text-gray-700">
        <h2 className="text-[15px] font-semibold text-gray-900">
          {datos.nombre} {datos.apellidos}
        </h2>
        <p>{[datos.tipo, datos.direccion, datos.direccion_extra].filter(Boolean).join(' · ')}</p>
        {datos.fecha_visita && (
          <p className="font-medium text-gray-900">
            {fechaVisitaLarga(datos.fecha_visita, datos.hora_visita)}
          </p>
        )}
        <p className="mt-1.5 text-xs text-gray-600">
          Al guardar se crea en Google Calendar y se avisa por email al equipo
          {datos.email
            ? ` y al cliente, en ${datos.idioma === 'Français' ? 'francés' : 'español'}.`
            : '. El cliente no recibe confirmación porque falta su email.'}
        </p>
      </div>
      <button
        type="button"
        onClick={pulsar}
        disabled={guardar.isPending}
        className={`mt-3 ${CLASE_PRINCIPAL}`}
      >
        <Send size={18} />
        {guardar.isPending ? 'Guardando…' : 'Guardar y avisar'}
      </button>
    </div>
  );
}
