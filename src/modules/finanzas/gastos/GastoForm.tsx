import { useEffect, useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowLeft,
  Paperclip,
  Receipt,
  UploadCloud,
  X,
  Eye,
  Building2,
  Coins,
  CreditCard,
} from 'lucide-react';
import { supabase } from '../../../lib/supabase';
import { useToast } from '../../../hooks/useToast';
import { Input } from '../../../components/ui/Input';
import { ImporteInput } from '../../../components/ui/ImporteInput';
import { FechaPicker } from '../../../components/ui/FechaPicker';
import { Select } from '../../../components/ui/Select';
import { Button } from '../../../components/ui/Button';
import { SelectorIva } from '../SelectorIva';
import { porcentajeIva, tipoIvaPorDefecto, esServicioSegunCuenta } from '../iva';
import type { Gasto, NuevoGasto } from './types';
import { ProveedorForm } from '../proveedores/ProveedorForm';
import type { Proveedor } from '../proveedores/types';
import { cuentaAlCambiarProveedor } from '../proveedores/cuentaHabitual';
import { CategoriaPicker } from './CategoriaPicker';
import { cuentaLabel, GRUPOS_CATEGORIA } from './categorias';
import { SelectorProveedor } from './SelectorProveedor';
import { VistaPreviaAdjunto } from './VistaPreviaAdjunto';
import {
  cuentaAmortizacionDe,
  registrarAsientoGasto,
  rectificarAsientos,
} from '../../../lib/asientosContables';
import { calcularIndemnizacionKm, tarifaPorCv, CV_OPCIONES } from './baremoKilometrico';
import { calcularKmIdaYVuelta } from '../../../lib/calcularKmIdaYVuelta';
import { MapsAutocomplete } from '../../google/MapsAutocomplete';
import type { LugarSeleccionado } from '../../google/MapsAutocomplete';
import { hoyLocalIso } from '../../../lib/fechas';
import { formatearPrecio } from '../lineas';
import { esKilometrico, mensajeFaltanDatos, validarGasto } from './validarGasto';

// Cuentas del grupo "Immobilisations" — comprar un activo así se enlaza automáticamente con la
// tabla `inmovilizado` al guardar (ver guardarMutation), en vez de dejarlo como un paso manual
// aparte en Fiscalidad → Inmovilizado que era fácil olvidar y dejaba el bilan/Liasse Fiscale
// descuadrados en silencio (hallazgo real, auditoría 2026-09-08).
const CUENTAS_INMOVILIZADO = new Set(
  GRUPOS_CATEGORIA.find((g) => g.id === 'immobilisations')?.cuentas ?? [],
);
const NUEVO_PROVEEDOR = '__nuevo__';
const TIPO_INTRACOM = 'INTRACOM';
// Compra a un proveedor de fuera de la UE (importación) — desde 2022 Francia autoliquida su TVA
// exactamente igual que una adquisición intracomunitaria (mismo mecanismo, cuenta deducible
// distinta: 445661 en vez de 445662 — ver asientosContables.ts), así que se trata en paralelo al
// caso INTRACOM en vez de un simple "no aplica" (hallazgo real, auditoría 2026-08-21: antes no
// existía ninguna opción para este caso).
const TIPO_IMPORTACION = 'IMPORTACION';
const CUENTA_KILOMETRICO = '6251';

// Cuentas verificadas 2026-08-16: 624 es "transports de biens" (fletes a terceros), no carburant ni
// desplazamientos propios — error real que tenían Gasolina y Peaje antes de esta corrección. '625' a
// secas ni siquiera existe como cuenta del catálogo (solo 6251/6256/6257), Comida tampoco apuntaba
// bien. Fuentes: keobiz.fr/le-mag/compte-compta-carburant, pennylane.com/fr/fiches-pratiques/plan-comptable/compte-6256-missions.
const PLANTILLAS_RAPIDAS = [
  { label: 'Gasolina', descripcion: 'Carburant véhicule', cuenta_contable: '6061' },
  {
    label: 'Peaje',
    descripcion: 'Péage autoroute — déplacement professionnel',
    cuenta_contable: '6251',
  },
  {
    label: 'Comida',
    descripcion: 'Repas seul en déplacement professionnel',
    cuenta_contable: '6256',
  },
  {
    label: 'Teléfono',
    descripcion: 'Reembolso 50% línea telefónica profesional',
    cuenta_contable: '626',
  },
];

function fechaHoy() {
  // Hora local, no UTC (auditoría 2026-09-26: de madrugada daba el día anterior).
  return hoyLocalIso();
}

function Seccion({
  numero,
  titulo,
  icono: Icono,
  children,
}: {
  numero: number;
  titulo: string;
  icono: typeof Receipt;
  children: ReactNode;
}) {
  return (
    <section className="bg-surface border border-gray-200 rounded-sm p-4">
      <div className="flex items-center gap-2 border-b border-gray-200 pb-2.5 mb-4">
        <span className="w-6 h-6 rounded-full bg-brand text-white text-xs font-bold flex items-center justify-center shrink-0">
          {numero}
        </span>
        <Icono size={14} className="text-brand" />
        <p className="text-sm font-semibold text-gray-900">{titulo}</p>
      </div>
      {children}
    </section>
  );
}

type FormState = {
  fecha: string;
  descripcion: string;
  categoria: string;
  proveedor_id: string | null;
  proveedor: string;
  pais: string;
  importe_total: number;
  tipo_iva: string;
  cuenta_contable: string;
  num_factura_proveedor: string;
  es_kilometrico: boolean;
  km: number;
  vehiculo_cv: number;
};

// Todos los gastos se registran en la EURL francesa, también los pagados en España: se compran con
// la cuenta y el nº de TVA intracomunitario de la empresa (decisión de Gabriel 2026-09-26).
const PAIS_GASTOS = 'Francia';
// Tipo por defecto de una compra: el normal francés (20 %). tipoIvaPorDefecto('Francia') da el 10 %
// de las obras de renovación, que es para lo que se factura, no para lo que se compra.
const TIPO_IVA_GASTO_POR_DEFECTO = 'TVA_20';

function vacio(): FormState {
  return {
    fecha: fechaHoy(),
    descripcion: '',
    categoria: '',
    proveedor_id: null,
    proveedor: '',
    pais: PAIS_GASTOS,
    importe_total: 0,
    tipo_iva: TIPO_IVA_GASTO_POR_DEFECTO,
    cuenta_contable: '',
    num_factura_proveedor: '',
    es_kilometrico: false,
    km: 0,
    vehiculo_cv: 6,
  };
}

function formDesdeGasto(g: Gasto): FormState {
  return {
    fecha: g.fecha ?? fechaHoy(),
    descripcion: g.descripcion ?? '',
    // Los gastos creados desde el banco o desde /rapido llegan con la cuenta pero sin categoría: se
    // deduce de la cuenta para que el formulario salga completo (petición de Gabriel 2026-11-04).
    categoria: g.categoria || (g.cuenta_contable ? cuentaLabel(g.cuenta_contable) : ''),
    proveedor_id: g.proveedor_id,
    proveedor: g.proveedor ?? '',
    pais: g.pais ?? PAIS_GASTOS,
    importe_total: (g.importe_base ?? 0) + (g.importe_iva ?? 0),
    tipo_iva:
      g.tipo_iva ??
      ((g.pais ?? PAIS_GASTOS) === PAIS_GASTOS ? TIPO_IVA_GASTO_POR_DEFECTO : 'IVA_21'),
    cuenta_contable: g.cuenta_contable ?? '',
    num_factura_proveedor: g.num_factura_proveedor ?? '',
    es_kilometrico: esKilometrico(g),
    km: g.km ?? 0,
    vehiculo_cv: g.vehiculo_cv ?? 5,
  };
}

type GastoFormProps = {
  onClose: () => void;
  gasto?: Gasto | null;
  duplicarDesde?: Gasto | null;
  // Solo para crear uno nuevo a partir de un movimiento bancario importado (ver BancoPage) —
  // el importe se trata como total con IVA, igual que el resto del formulario.
  prefill?: { fecha?: string; descripcion?: string; importeTotal?: number };
  onGuardado?: (id: string) => void;
  // "Registrar pago" de un gasto pendiente (ticket de /rapido, gasto creado por el banco): al guardar
  // pasa a 'pagado' y se contabiliza, igual que el botón de la lista, pero tras completar los datos.
  confirmarPago?: boolean;
};

export function GastoForm({
  onClose,
  gasto,
  duplicarDesde,
  prefill,
  onGuardado,
  confirmarPago = false,
}: GastoFormProps) {
  const toast = useToast();
  const queryClient = useQueryClient();
  const [form, setForm] = useState<FormState>(() => {
    if (gasto) return formDesdeGasto(gasto);
    if (duplicarDesde) {
      const copia = formDesdeGasto(duplicarDesde);
      // Un duplicado de un gasto antiguo registrado como España nace ya en Francia, con un tipo francés.
      const tipoIva = copia.pais === PAIS_GASTOS ? copia.tipo_iva : TIPO_IVA_GASTO_POR_DEFECTO;
      return {
        ...copia,
        pais: PAIS_GASTOS,
        tipo_iva: tipoIva,
        fecha: fechaHoy(),
        num_factura_proveedor: '',
      };
    }
    if (prefill) {
      return {
        ...vacio(),
        fecha: prefill.fecha ?? fechaHoy(),
        descripcion: prefill.descripcion ?? '',
        importe_total: prefill.importeTotal ?? 0,
      };
    }
    return vacio();
  });
  // adjunto.path es lo que se persiste en gastos.adjunto_url (bucket privado, el nombre de columna
  // se mantiene por compatibilidad) — adjunto.url es una signed URL de corta duración solo para
  // previsualizar en esta sesión, nunca se guarda.
  const [adjunto, setAdjunto] = useState<{
    path: string;
    url: string;
    nombre: string;
    tipo: string;
  } | null>(null);

  useEffect(() => {
    if (!gasto?.adjunto_url) return;
    let cancelado = false;
    supabase.storage
      .from('justificantes')
      .createSignedUrl(gasto.adjunto_url, 3600)
      .then(({ data, error }) => {
        if (cancelado) return;
        if (error) {
          toast.error(`No se pudo cargar el justificante: ${error.message}`);
          return;
        }
        setAdjunto({
          path: gasto.adjunto_url!,
          url: data.signedUrl,
          nombre: gasto.adjunto_nombre ?? '',
          tipo: gasto.adjunto_tipo ?? '',
        });
      });
    return () => {
      cancelado = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gasto?.id]);
  const [subiendo, setSubiendo] = useState(false);
  const [arrastrando, setArrastrando] = useState(false);
  const [vistaPreviaAbierta, setVistaPreviaAbierta] = useState(false);
  const [creandoProveedor, setCreandoProveedor] = useState(false);
  // La cuenta habitual del proveedor solo se propone mientras nadie haya elegido la cuenta: una que ya
  // traía el gasto (edición, duplicado) o que se eligió aquí (categoría, plantilla, kilometraje) no se pisa.
  const [cuentaTocadaAMano, setCuentaTocadaAMano] = useState(
    () => !!(gasto?.cuenta_contable || duplicarDesde?.cuenta_contable),
  );
  const [mostrandoCategorias, setMostrandoCategorias] = useState(false);
  const [modoImporte, setModoImporte] = useState<'total' | 'base'>('total');
  const [direccionVisita, setDireccionVisita] = useState('');
  const [calculandoKm, setCalculandoKm] = useState(false);

  // 231 (inmovilizado en curso) no se amortiza hasta que se termina: no se da de alta como activo
  // (auditoría 2026-10-01).
  const esInmovilizado =
    !!form.cuenta_contable &&
    CUENTAS_INMOVILIZADO.has(form.cuenta_contable) &&
    form.cuenta_contable !== '231';
  const [duracionAmortizacion, setDuracionAmortizacion] = useState(5);
  // Si el gasto ya estaba enlazado a un activo, precarga su duración real en vez del default —
  // editar otro campo del gasto no debe pisar en silencio la duración de amortización ya decidida.
  const { data: inmovilizadoVinculado } = useQuery({
    queryKey: ['inmovilizado', gasto?.inmovilizado_id],
    enabled: !!gasto?.inmovilizado_id,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('inmovilizado')
        .select('duracion_anios, cuenta_pcg')
        .eq('id', gasto!.inmovilizado_id!)
        .single();
      if (error) throw error;
      return data as { duracion_anios: number; cuenta_pcg: string };
    },
  });
  useEffect(() => {
    if (inmovilizadoVinculado) setDuracionAmortizacion(inmovilizadoVinculado.duracion_anios);
  }, [inmovilizadoVinculado]);

  const { data: proveedores } = useQuery({
    queryKey: ['proveedores'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('proveedores')
        .select('*')
        .is('eliminado_en', null)
        .order('razon_social', { ascending: true });
      if (error) throw error;
      return data as Proveedor[];
    },
  });
  // Orden alfabético aplicado aquí: ['proveedores'] la comparte ProveedoresPage ordenada por fecha.
  const proveedoresOrdenados = useMemo(
    () =>
      [...(proveedores ?? [])].sort((a, b) =>
        (a.razon_social ?? '').localeCompare(b.razon_social ?? '', 'es'),
      ),
    [proveedores],
  );

  const conCuentaHabitual = (f: FormState, proveedor: Proveedor | null | undefined): FormState => {
    const cuenta = cuentaAlCambiarProveedor({
      cuentaActual: f.cuenta_contable,
      cuentaTocadaAMano,
      proveedor,
    });
    return cuenta === f.cuenta_contable
      ? f
      : { ...f, cuenta_contable: cuenta, categoria: cuentaLabel(cuenta) };
  };

  const handleSeleccionarProveedor = (valor: string) => {
    if (valor === NUEVO_PROVEEDOR) {
      setCreandoProveedor(true);
      return;
    }
    const proveedor = proveedores?.find((p) => p.id === valor);
    setForm((f) =>
      conCuentaHabitual(
        { ...f, proveedor_id: valor || null, proveedor: proveedor?.razon_social ?? '' },
        proveedor,
      ),
    );
  };

  const handleProveedorCreado = (proveedor: Proveedor) => {
    setForm((f) =>
      conCuentaHabitual(
        { ...f, proveedor_id: proveedor.id, proveedor: proveedor.razon_social ?? '' },
        proveedor,
      ),
    );
    setCreandoProveedor(false);
  };

  // "Registrar pago" de un pendiente (banco, /rapido) que ya trae proveedor pero no cuenta: se propone
  // la habitual en cuanto se cargan los proveedores.
  useEffect(() => {
    if (!confirmarPago || !proveedores || !form.proveedor_id) return;
    const proveedor = proveedores.find((p) => p.id === form.proveedor_id);
    setForm((f) => conCuentaHabitual(f, proveedor));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [proveedores]);

  const aplicarPlantilla = (plantilla: (typeof PLANTILLAS_RAPIDAS)[number]) => {
    setCuentaTocadaAMano(true);
    setForm((f) => ({
      ...f,
      categoria: cuentaLabel(plantilla.cuenta_contable),
      descripcion: plantilla.descripcion,
      cuenta_contable: plantilla.cuenta_contable,
    }));
  };

  const activarKilometrico = () => {
    setCuentaTocadaAMano(true);
    setForm((f) => ({
      ...f,
      es_kilometrico: true,
      categoria: cuentaLabel(CUENTA_KILOMETRICO),
      cuenta_contable: CUENTA_KILOMETRICO,
      tipo_iva: 'EXENTO',
      // El barème kilométrique y la exención de cotisations/IR es una regla francesa (TNS/IS) — sin
      // esto, un gasto kilométrico se podía quedar en 'España' por defecto y no generaba asiento
      // contable ni contaba en el Simulador (que solo suma gastos de Francia con km).
      pais: 'Francia',
    }));
    setDireccionVisita('');
  };

  const handleSeleccionarDireccionVisita = async (lugar: LugarSeleccionado) => {
    setDireccionVisita(lugar.direccion);
    if (lugar.lat == null || lugar.lng == null) return;
    setCalculandoKm(true);
    const km = await calcularKmIdaYVuelta({ lat: lugar.lat, lng: lugar.lng });
    setCalculandoKm(false);
    if (km != null) setForm((f) => ({ ...f, km }));
  };

  const esIntracomunitario = form.tipo_iva === TIPO_INTRACOM;
  const esImportacion = form.tipo_iva === TIPO_IMPORTACION;
  // Solo 681 (dotations aux amortissements — sin IVA, apunte contable interno) — NO toda la
  // familia 68x. 686 (dotations financières) es un gasto financiero real, con contrapartida en
  // banco como cualquier otro y con su propio IVA si lo lleva (p. ej. comisión bancaria con TVA);
  // agruparlo aquí con 681 le forzaba "Exento" y le quitaba el IVA deducible sin poder evitarlo
  // (bug real, corregido 2026-09-10 — mismo criterio que ya aplicaba asientosContables.ts desde
  // el 31 ago. 2026, esta comprobación se había quedado sin actualizar).
  const esAmortizacion = form.cuenta_contable.startsWith('681');
  const porcentaje =
    esIntracomunitario || esImportacion || esAmortizacion || form.es_kilometrico
      ? 0
      : porcentajeIva(form.tipo_iva);
  const importeTotalEfectivo = form.es_kilometrico
    ? calcularIndemnizacionKm(form.km, form.vehiculo_cv)
    : form.importe_total;
  const importeBase =
    porcentaje > 0 ? importeTotalEfectivo / (1 + porcentaje / 100) : importeTotalEfectivo;
  const importeIvaDeducible = importeTotalEfectivo - importeBase;

  useEffect(() => {
    if (esAmortizacion && form.tipo_iva !== 'EXENTO') {
      setForm((f) => ({ ...f, tipo_iva: 'EXENTO' }));
    }
  }, [esAmortizacion, form.tipo_iva]);

  useEffect(() => {
    if (form.es_kilometrico && form.tipo_iva !== 'EXENTO') {
      setForm((f) => ({
        ...f,
        tipo_iva: 'EXENTO',
        cuenta_contable: f.cuenta_contable || CUENTA_KILOMETRICO,
      }));
    }
  }, [form.es_kilometrico, form.tipo_iva]);

  const handleImporteChange = (valorBruto: number) => {
    // Mismo clamp que ya aplica LineasEditor.tsx en precio_unit — un importe negativo aquí
    // contamina el Asistente de IVA, el Libro Mayor y, si la cuenta es de inmovilizado, el
    // valor_adquisicion del activo (bug real, corregido 2026-09-10).
    const valor = Math.max(0, valorBruto);
    if (modoImporte === 'base') {
      setForm((f) => ({
        ...f,
        importe_total: porcentaje > 0 ? valor * (1 + porcentaje / 100) : valor,
      }));
    } else {
      setForm((f) => ({ ...f, importe_total: valor }));
    }
  };

  const TAMANO_MAX_ADJUNTO = 10 * 1024 * 1024; // 10 MB

  const handleSubirAdjunto = async (file: File) => {
    // El accept="image/*,.pdf" del <input type="file"> solo restringe el selector nativo —
    // arrastrar-y-soltar lo saltaba por completo, y no había límite de tamaño en ningún punto
    // antes de subir a Storage (bug real corregido 2026-08-11).
    if (!file.type.startsWith('image/') && file.type !== 'application/pdf') {
      toast.error('Solo se admiten imágenes o PDF como justificante');
      return;
    }
    if (file.size > TAMANO_MAX_ADJUNTO) {
      toast.error(`El archivo pesa demasiado (máximo ${TAMANO_MAX_ADJUNTO / 1024 / 1024} MB)`);
      return;
    }
    setSubiendo(true);
    const extension = file.name.split('.').pop() ?? 'jpg';
    const path = `gastos/${crypto.randomUUID()}.${extension}`;
    const { error } = await supabase.storage
      .from('justificantes')
      .upload(path, file, { contentType: file.type });
    if (error) {
      setSubiendo(false);
      toast.error(error.message);
      return;
    }
    const { data, error: errorFirma } = await supabase.storage
      .from('justificantes')
      .createSignedUrl(path, 3600);
    setSubiendo(false);
    if (errorFirma) {
      toast.error(errorFirma.message);
      return;
    }
    // Si se reemplaza un adjunto subido en esta misma edición (aún sin guardar), se borra ya. El que
    // ya estaba guardado en el gasto NO se borra hasta guardar (borrarJustificanteSustituido): antes
    // se borraba al momento y, si se cancelaba el formulario, el gasto — documento contable que hay
    // que conservar 10 años — quedaba apuntando a un fichero inexistente (auditoría 2026-10-01).
    if (adjunto?.path && adjunto.path !== gasto?.adjunto_url) {
      const { error: errorBorrado } = await supabase.storage
        .from('justificantes')
        .remove([adjunto.path]);
      if (errorBorrado)
        console.warn(
          'No se pudo borrar el justificante anterior en Storage:',
          errorBorrado.message,
        );
    }
    setAdjunto({ path, url: data.signedUrl, nombre: file.name, tipo: file.type });
  };

  // Un gasto que sigue pendiente de revisar puede guardarse incompleto (no se contabiliza todavía);
  // todo lo que acaba 'pagado' — nuevo, editado o confirmado — debe tener sus datos legales.
  const estadoFinal: Gasto['estado_gasto'] = confirmarPago
    ? 'pagado'
    : (gasto?.estado_gasto ?? 'pagado');

  const guardarMutation = useMutation({
    mutationFn: async () => {
      if (estadoFinal === 'pagado') {
        const faltan = validarGasto({
          fecha: form.fecha,
          importe_base: importeBase,
          importe_iva: importeIvaDeducible,
          tipo_iva: form.tipo_iva,
          cuenta_contable: form.cuenta_contable || null,
          proveedor: form.proveedor || null,
          num_factura_proveedor: form.num_factura_proveedor || null,
          adjunto_url: adjunto?.path ?? null,
          km: form.es_kilometrico ? form.km : null,
          vehiculo_cv: form.es_kilometrico ? form.vehiculo_cv : null,
          proveedorIdentificador:
            proveedores?.find((p) => p.id === form.proveedor_id)?.identificador ?? null,
        });
        if (faltan.length > 0) throw new Error(mensajeFaltanDatos(faltan));
      }

      // Enlace con Inmovilizado — antes de guardar el gasto, para poder incluir su id en el mismo
      // insert/update en vez de un segundo paso separado. Si falla, el gasto entero no se guarda
      // (el usuario puede reintentar) — mejor eso que un gasto de inmovilizado sin activo vinculado
      // otra vez, que es exactamente el bug que esto corrige.
      let inmovilizadoId = gasto?.inmovilizado_id ?? null;
      if (esInmovilizado) {
        const datosActivo = {
          descripcion: form.descripcion || form.proveedor || 'Activo sin descripción',
          cuenta_pcg: form.cuenta_contable,
          fecha_adquisicion: form.fecha,
          valor_adquisicion: Math.round(importeBase * 100) / 100,
          duracion_anios: duracionAmortizacion,
        };
        if (inmovilizadoId) {
          // Solo se sobrescribe el activo si ESTA edición cambió de verdad alguno de los 5 campos
          // compartidos con GastoForm — antes se pisaba en cada guardado, aunque el único cambio
          // fuera el adjunto o el proveedor, deshaciendo en silencio cualquier corrección manual
          // hecha después en Fiscalidad → Inmovilizado (ActivoForm edita los mismos campos de forma
          // independiente). Hallazgo real, auditoría 2026-09-21.
          const cambioDescripcion =
            datosActivo.descripcion !==
            (gasto?.descripcion || gasto?.proveedor || 'Activo sin descripción');
          const cambioCuenta = datosActivo.cuenta_pcg !== gasto?.cuenta_contable;
          const cambioFecha = datosActivo.fecha_adquisicion !== gasto?.fecha;
          const cambioValor = datosActivo.valor_adquisicion !== gasto?.importe_base;
          const cambioDuracion =
            inmovilizadoVinculado != null &&
            datosActivo.duracion_anios !== inmovilizadoVinculado.duracion_anios;
          if (
            !gasto ||
            cambioDescripcion ||
            cambioCuenta ||
            cambioFecha ||
            cambioValor ||
            cambioDuracion
          ) {
            const { error } = await supabase
              .from('inmovilizado')
              .update(datosActivo)
              .eq('id', inmovilizadoId);
            if (error) throw error;
          }
        } else {
          const { data, error } = await supabase
            .from('inmovilizado')
            .insert(datosActivo)
            .select('id')
            .single();
          if (error) throw error;
          inmovilizadoId = data.id as string;
        }
      } else if (inmovilizadoId && !form.cuenta_contable?.startsWith('681')) {
        // Una dotación (681) sigue enlazada a su activo: si se desvinculaba al editarla, "Generar
        // dotación" ya no la encontraba y la volvía a crear (doble amortización — auditoría 2026-10-01).
        // La cuenta ya no es de Immobilisations (el usuario la cambió) — se desvincula el gasto,
        // pero el activo NO se borra (puede tener dotaciones de amortización ya generadas).
        inmovilizadoId = null;
      }

      const nuevo: NuevoGasto = {
        fecha: form.fecha,
        descripcion:
          (form.es_kilometrico && form.km > 0
            ? form.descripcion.replace('(km pendiente de completar)', `(${form.km} km)`)
            : form.descripcion) ||
          (form.es_kilometrico
            ? `Indemnité kilométrique — ${form.km} km (${form.vehiculo_cv} CV)`
            : null),
        categoria: form.categoria || null,
        proveedor: form.proveedor || null,
        proveedor_id: form.proveedor_id,
        importe_base: Math.round(importeBase * 100) / 100,
        tipo_iva: form.tipo_iva,
        importe_iva: Math.round(importeIvaDeducible * 100) / 100,
        pais: form.pais,
        cuenta_contable: form.cuenta_contable || null,
        visita_id: null,
        adjunto_url: adjunto?.path ?? null,
        adjunto_nombre: adjunto?.nombre ?? null,
        adjunto_tipo: adjunto?.tipo ?? null,
        num_factura_proveedor: form.num_factura_proveedor || null,
        inmovilizado_id: inmovilizadoId,
        km: form.es_kilometrico ? form.km : null,
        vehiculo_cv: form.es_kilometrico ? form.vehiculo_cv : null,
        // Un gasto creado a mano aquí siempre se considera ya pagado. Al editar uno que ya existe
        // se preserva su estado_gasto tal cual estaba — aprobarlo es una acción explícita vía
        // "Registrar pago" en GastosPage, nunca un efecto colateral de corregir un campo (bug
        // real corregido 2026-08-18: editar un gasto de kilometraje pendiente lo aprobaba y
        // contabilizaba en silencio, sin pasar por esa revisión).
        estado_gasto: estadoFinal,
      };

      if (gasto) {
        const { error } = await supabase.from('gastos').update(nuevo).eq('id', gasto.id);
        if (error) throw error;
        return gasto.id;
      }
      const { data, error } = await supabase.from('gastos').insert(nuevo).select('id').single();
      if (error) throw error;
      return data.id as string;
    },
    onSuccess: async (id) => {
      // Ya guardado con el justificante nuevo (o sin ninguno): ahora sí se borra el que se sustituyó.
      if (gasto?.adjunto_url && gasto.adjunto_url !== (adjunto?.path ?? null)) {
        const { error: errorBorrado } = await supabase.storage
          .from('justificantes')
          .remove([gasto.adjunto_url]);
        if (errorBorrado)
          console.warn(
            'No se pudo borrar el justificante sustituido en Storage:',
            errorBorrado.message,
          );
      }
      queryClient.invalidateQueries({ queryKey: ['gastos'] });
      queryClient.invalidateQueries({ queryKey: ['asientos_contables'] });
      toast.success(
        confirmarPago
          ? 'Gasto registrado como pagado'
          : gasto
            ? 'Gasto actualizado'
            : 'Gasto registrado',
      );
      if (esInmovilizado) {
        queryClient.invalidateQueries({ queryKey: ['inmovilizado'] });
        toast.success('Activo sincronizado en Fiscalidad → Inmovilizado');
      } else if (gasto?.inmovilizado_id) {
        toast.warning(
          'La cuenta ya no es de Immobilisations: el gasto se desvinculó del activo (el activo no se ha borrado).',
        );
      }
      // Se corrige siempre el asiento desde cero (rectificarAsientos no hace nada si nunca existió
      // — un gasto nuevo, o uno que seguía "pendiente" de revisión sin contabilizar todavía) y se
      // registra uno nuevo si sigue siendo de Francia. Una sola rama para crear/editar en vez de
      // dos con lógica distinta, y se espera (await) el resultado antes de cerrar el formulario —
      // si no, un fallo de red puede perderse en silencio si el usuario navega justo después de ver
      // "Gasto guardado" (mismo hallazgo real que en FacturaForm.tsx, auditoría 2026-09-08).
      const yaContabilizable = estadoFinal === 'pagado';
      if (id && yaContabilizable) {
        try {
          await rectificarAsientos('gasto', id, 'creacion');
          if (form.pais === 'Francia') {
            await registrarAsientoGasto({
              id,
              fecha: form.fecha,
              descripcion: form.descripcion || null,
              proveedor: form.proveedor || null,
              cuenta_contable: form.cuenta_contable || null,
              importe_base: Math.round(importeBase * 100) / 100,
              importe_iva: Math.round(importeIvaDeducible * 100) / 100,
              tipo_iva: form.tipo_iva,
              km: form.es_kilometrico ? form.km : null,
              cuenta_amortizacion:
                esAmortizacion && inmovilizadoVinculado
                  ? cuentaAmortizacionDe(inmovilizadoVinculado.cuenta_pcg)
                  : null,
            });
          }
        } catch (error) {
          toast.warning(
            `Gasto guardado, pero no se pudo actualizar el libro diario: ${(error as Error).message}`,
          );
        }
      }
      if (id) onGuardado?.(id);
      onClose();
    },
    onError: (error) => toast.error(error.message),
  });

  const esImagenAdjunto = adjunto?.tipo
    ? adjunto.tipo.startsWith('image/')
    : !adjunto?.url.toLowerCase().includes('.pdf');

  // Página completa en vez de modal — con 12 grupos y ~50 cuentas del PCG no cabía con comodidad
  // en un modal (hallazgo real, auditoría 2026-08-21).
  if (mostrandoCategorias) {
    return (
      <div className="max-w-5xl mx-auto animate-[scale-in_180ms_ease-out]">
        <CategoriaPicker
          seleccionActual={form.cuenta_contable}
          onVolver={() => setMostrandoCategorias(false)}
          onSeleccionar={(categoria, cuenta_contable) => {
            setForm((f) => ({ ...f, categoria, cuenta_contable }));
            setCuentaTocadaAMano(true);
            setMostrandoCategorias(false);
          }}
        />
      </div>
    );
  }

  return (
    <div className="max-w-5xl mx-auto animate-[scale-in_180ms_ease-out]">
      <div className="flex items-center justify-between gap-2 flex-wrap mb-5">
        <button
          onClick={onClose}
          className="flex items-center gap-1.5 text-sm text-gray-500 hover:text-gray-800"
        >
          <ArrowLeft size={15} />
          Volver a gastos
        </button>
        {!creandoProveedor && (
          <Button onClick={() => guardarMutation.mutate()} disabled={guardarMutation.isPending}>
            {guardarMutation.isPending ? 'Guardando...' : 'Guardar'}
          </Button>
        )}
      </div>

      {creandoProveedor ? (
        <ProveedorForm
          variante="inline"
          open
          onClose={() => setCreandoProveedor(false)}
          proveedor={null}
          onCreado={handleProveedorCreado}
        />
      ) : (
        <>
          <h1 className="text-xl font-bold text-gray-900 mb-1">
            {confirmarPago ? 'Completar y registrar gasto' : gasto ? 'Editar gasto' : 'Nuevo gasto'}
          </h1>
          <p className="text-sm text-gray-500 mb-6">
            {confirmarPago
              ? 'Completa los datos que falten: al guardar, el gasto queda registrado como pagado y pasa a la contabilidad.'
              : gasto
                ? 'Modifica los datos del gasto y su justificante.'
                : 'Registra un nuevo gasto y adjunta su justificante.'}
          </p>

          {!gasto && (
            <div className="flex gap-2 mb-4">
              <span className="text-xs text-gray-400 self-center mr-1">Plantillas rápidas:</span>
              {PLANTILLAS_RAPIDAS.map((p) => (
                <Button
                  key={p.label}
                  size="sm"
                  variant="secondary"
                  onClick={() => aplicarPlantilla(p)}
                >
                  {p.label}
                </Button>
              ))}
              <Button size="sm" variant="secondary" onClick={activarKilometrico}>
                Indemnité kilométrique
              </Button>
            </div>
          )}

          <div className="flex flex-col gap-4">
            <Seccion numero={1} titulo="Proveedor" icono={Building2}>
              <SelectorProveedor
                proveedores={proveedoresOrdenados}
                value={form.proveedor_id}
                nombreLibre={form.proveedor}
                onChange={(id) => handleSeleccionarProveedor(id ?? '')}
                onNuevo={() => handleSeleccionarProveedor(NUEVO_PROVEEDOR)}
              />
            </Seccion>

            <Seccion numero={2} titulo="Detalles del gasto" icono={Receipt}>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <FechaPicker
                  label="Fecha"
                  value={form.fecha}
                  onChange={(fecha) => setForm((f) => ({ ...f, fecha }))}
                />
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wide text-gray-500 mb-1">
                    Categoría contable
                  </label>
                  <button
                    type="button"
                    onClick={() => setMostrandoCategorias(true)}
                    className="w-full border border-gray-200 rounded-sm px-2.5 py-1.5 text-sm text-left bg-surface hover:border-brand focus:border-brand focus:outline-none truncate"
                  >
                    {form.categoria || '— Elegir categoría —'}
                  </button>
                </div>
                {esInmovilizado && (
                  <div className="sm:col-span-2 bg-purple-50 border border-purple-200 rounded-sm p-2.5">
                    <Input
                      label="Duración de amortización (años)"
                      type="number"
                      min={1}
                      value={duracionAmortizacion}
                      onChange={(e) => setDuracionAmortizacion(Math.max(1, Number(e.target.value)))}
                      hint={
                        gasto?.inmovilizado_id
                          ? 'Este gasto ya está enlazado a un activo en Fiscalidad → Inmovilizado — se mantendrá sincronizado.'
                          : 'Cuenta de Immobilisations: al guardar se da de alta automáticamente en Fiscalidad → Inmovilizado.'
                      }
                    />
                  </div>
                )}
                <div className="sm:col-span-2">
                  <Input
                    label="Descripción"
                    value={form.descripcion}
                    onChange={(e) => setForm((f) => ({ ...f, descripcion: e.target.value }))}
                  />
                </div>
                <Input
                  label="Nº factura proveedor"
                  value={form.num_factura_proveedor}
                  onChange={(e) =>
                    setForm((f) => ({ ...f, num_factura_proveedor: e.target.value }))
                  }
                />
                {/* Sin selector de país: todo gasto va a la EURL francesa. Los 2 gastos antiguos que
                    quedaron como España conservan su país al editarlos (no se cambia la contabilidad
                    en silencio). */}
                <div>
                  <p className="block text-xs font-semibold uppercase tracking-wide text-gray-500 mb-1">
                    País del gasto
                  </p>
                  <p className="text-sm text-gray-700 py-1.5">
                    {form.pais === PAIS_GASTOS
                      ? 'Francia — EURL'
                      : `${form.pais} (registro anterior)`}
                  </p>
                </div>
              </div>
            </Seccion>

            <Seccion numero={3} titulo="Importe e IVA" icono={Coins}>
              {form.es_kilometrico ? (
                <>
                  <div className="mb-3">
                    <MapsAutocomplete
                      label="Dirección de la visita (calcula los km ida y vuelta desde el taller — 4 Avenue des Allées)"
                      value={direccionVisita}
                      onChange={setDireccionVisita}
                      onSelect={handleSeleccionarDireccionVisita}
                    />
                    {calculandoKm && (
                      <p className="text-xs text-gray-400 mt-1">Calculando distancia...</p>
                    )}
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-3">
                    <Input
                      label="Kilómetros recorridos (ida y vuelta)"
                      type="number"
                      min={0}
                      value={form.km}
                      onChange={(e) => setForm((f) => ({ ...f, km: Number(e.target.value) }))}
                    />
                    <Select
                      label="Puissance fiscale del vehículo (CV)"
                      options={CV_OPCIONES.map((cv) => ({ value: String(cv), label: `${cv} CV` }))}
                      value={String(form.vehiculo_cv)}
                      onChange={(e) =>
                        setForm((f) => ({ ...f, vehiculo_cv: Number(e.target.value) }))
                      }
                    />
                  </div>
                  <div className="bg-brand-light rounded-sm px-4 py-3 flex items-center justify-between mb-3">
                    <p className="text-xs text-gray-600">
                      Barème kilométrique 2026: {form.km} km × {tarifaPorCv(form.vehiculo_cv)} €/km
                    </p>
                    <p className="text-base font-semibold text-brand">
                      {formatearPrecio(importeTotalEfectivo)}
                    </p>
                  </div>
                  <p className="text-xs text-gray-400 mb-3">
                    Indemnité kilométrique por uso profesional puntual de un vehículo personal — sin
                    IVA (no es una compra, es un reembolso). Válido hasta 5.000 km/año; si este
                    vehículo supera esa cifra en el ejercicio, avisa para ajustar el cálculo (la
                    fórmula cambia por tramos).
                  </p>
                  <button
                    type="button"
                    onClick={() => setForm((f) => ({ ...f, es_kilometrico: false }))}
                    className="text-xs text-gray-500 hover:text-gray-800 underline mb-3"
                  >
                    Cambiar a gasto normal
                  </button>
                </>
              ) : (
                <>
                  <div className="flex items-center justify-between mb-3">
                    <label className="block text-xs font-semibold uppercase tracking-wide text-gray-500">
                      {modoImporte === 'base'
                        ? 'Base imponible (sin IVA)'
                        : 'Importe total (con IVA)'}
                    </label>
                    <div className="inline-flex rounded-sm border border-gray-200 overflow-hidden text-xs shrink-0">
                      <button
                        type="button"
                        onClick={() => setModoImporte('total')}
                        className={`px-2.5 py-1 ${modoImporte === 'total' ? 'bg-brand text-white' : 'bg-surface text-gray-600 hover:bg-gray-50'}`}
                      >
                        Total con IVA
                      </button>
                      <button
                        type="button"
                        onClick={() => setModoImporte('base')}
                        className={`px-2.5 py-1 border-l border-gray-200 ${
                          modoImporte === 'base'
                            ? 'bg-brand text-white'
                            : 'bg-surface text-gray-600 hover:bg-gray-50'
                        }`}
                      >
                        Base sin IVA
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-4">
                    <ImporteInput
                      value={
                        modoImporte === 'base'
                          ? Number(importeBase.toFixed(2))
                          : Number(form.importe_total.toFixed(2))
                      }
                      onChange={handleImporteChange}
                    />
                    {esIntracomunitario || esImportacion ? (
                      <p className="text-xs text-gray-500 border border-gray-200 rounded-sm px-2.5 py-1.5 bg-gray-50 self-center">
                        Sin IVA — autoliquidación
                      </p>
                    ) : esAmortizacion ? (
                      <p className="text-xs text-gray-500 border border-gray-200 rounded-sm px-2.5 py-1.5 bg-gray-50 self-center">
                        Sin IVA — apunte contable
                      </p>
                    ) : (
                      <SelectorIva
                        pais={form.pais}
                        value={form.tipo_iva}
                        onChange={(tipo_iva) => setForm((f) => ({ ...f, tipo_iva }))}
                      />
                    )}
                  </div>

                  {form.pais === PAIS_GASTOS &&
                    !esIntracomunitario &&
                    !esImportacion &&
                    !esAmortizacion && (
                      <p className="text-xs text-gray-400 mb-3">
                        Ticket de España con IVA español (gasolina, material…): el IVA sí se paga,
                        pero no se puede restar en la declaración de TVA francesa, así que forma
                        parte del coste. Elige «Exento» (aquí significa «sin TVA francesa
                        deducible», no que no te cobraran IVA) e introduce el total pagado. Solo si
                        el proveedor facturó sin IVA con el nº de TVA intracomunitario de la EURL,
                        marca «Intracomunitaria».
                      </p>
                    )}
                  {esAmortizacion && (
                    <p className="text-xs text-gray-400 mb-3">
                      Las dotaciones a amortizaciones son un apunte contable interno, no una factura
                      de proveedor — no llevan IVA deducible, por lo que no sumarán nada en el
                      Asistente de IVA.
                    </p>
                  )}
                </>
              )}

              {!form.es_kilometrico && (
                <>
                  <div className="mb-3">
                    <p className="text-xs uppercase tracking-wide text-gray-500 mb-1">
                      Origen de la compra
                    </p>
                    <div className="inline-flex border border-gray-200 rounded-sm overflow-hidden text-sm">
                      <button
                        type="button"
                        disabled={esAmortizacion}
                        onClick={() =>
                          setForm((f) => ({
                            ...f,
                            tipo_iva:
                              f.pais === PAIS_GASTOS
                                ? TIPO_IVA_GASTO_POR_DEFECTO
                                : tipoIvaPorDefecto(f.pais),
                          }))
                        }
                        className={`px-2.5 py-1 ${!esIntracomunitario && !esImportacion ? 'bg-brand text-white' : 'bg-surface text-gray-600 hover:bg-gray-50'}`}
                      >
                        Nacional
                      </button>
                      <button
                        type="button"
                        disabled={esAmortizacion}
                        onClick={() => setForm((f) => ({ ...f, tipo_iva: TIPO_INTRACOM }))}
                        className={`px-2.5 py-1 border-l border-gray-200 ${esIntracomunitario ? 'bg-brand text-white' : 'bg-surface text-gray-600 hover:bg-gray-50'}`}
                      >
                        Intracomunitario (UE)
                      </button>
                      <button
                        type="button"
                        disabled={esAmortizacion}
                        onClick={() => setForm((f) => ({ ...f, tipo_iva: TIPO_IMPORTACION }))}
                        className={`px-2.5 py-1 border-l border-gray-200 ${esImportacion ? 'bg-brand text-white' : 'bg-surface text-gray-600 hover:bg-gray-50'}`}
                      >
                        Importación (fuera de UE)
                      </button>
                    </div>
                  </div>
                  {(esIntracomunitario || esImportacion) && (
                    <p className="text-xs text-gray-400 mb-3">
                      El importe total se registra como base, sin IVA soportado directo. Se
                      declarará por autoliquidación en el Asistente de IVA
                      {esImportacion
                        ? ' (importación fuera de la UE, líneas A4 e I1)'
                        : esServicioSegunCuenta(form.cuenta_contable)
                          ? ' como servicio (línea A3), por la cuenta elegida'
                          : ' como compra de bienes (líneas B2 y 17), por la cuenta elegida'}
                      .
                    </p>
                  )}

                  <div className="bg-brand-light rounded-sm px-4 py-3 grid grid-cols-1 sm:grid-cols-3 gap-4">
                    <div>
                      <p className="text-xs uppercase tracking-wide text-gray-500">Base</p>
                      <p className="text-sm text-gray-900">{formatearPrecio(importeBase)}</p>
                    </div>
                    <div>
                      <p className="text-xs uppercase tracking-wide text-gray-500">
                        IVA deducible ({porcentaje}%)
                      </p>
                      <p className="text-sm text-gray-900">
                        {formatearPrecio(importeIvaDeducible)}
                      </p>
                    </div>
                    <div className="text-right">
                      <p className="text-xs uppercase tracking-wide text-gray-500">Total</p>
                      <p className="text-base font-semibold text-brand">
                        {formatearPrecio(importeTotalEfectivo)}
                      </p>
                    </div>
                  </div>
                </>
              )}
            </Seccion>

            <Seccion numero={4} titulo="Justificante" icono={CreditCard}>
              {adjunto ? (
                <div className="flex items-center justify-between border border-gray-200 rounded-sm px-3 py-2 bg-gray-50">
                  <button
                    type="button"
                    onClick={() => setVistaPreviaAbierta(true)}
                    className="flex items-center gap-2.5 text-left overflow-hidden"
                  >
                    {esImagenAdjunto ? (
                      <img
                        src={adjunto.url}
                        alt=""
                        className="w-9 h-9 object-cover rounded-sm border border-gray-200 shrink-0"
                      />
                    ) : (
                      <span className="w-9 h-9 rounded-sm bg-brand-light flex items-center justify-center shrink-0">
                        <Paperclip size={14} className="text-brand" />
                      </span>
                    )}
                    <span className="flex items-center gap-1 text-brand text-sm hover:underline truncate">
                      <Eye size={13} />
                      {adjunto.nombre || 'Ver adjunto'}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      // Solo si se subió en esta edición; el guardado se borra al guardar (ver handleSubirAdjunto).
                      if (adjunto?.path && adjunto.path !== gasto?.adjunto_url) {
                        supabase.storage
                          .from('justificantes')
                          .remove([adjunto.path])
                          .then(({ error }) => {
                            if (error)
                              console.warn(
                                'No se pudo borrar el justificante en Storage:',
                                error.message,
                              );
                          });
                      }
                      setAdjunto(null);
                    }}
                    className="text-gray-400 hover:text-red-600 shrink-0 ml-2"
                    title="Quitar justificante"
                  >
                    <X size={15} />
                  </button>
                </div>
              ) : (
                <label
                  onDragOver={(e) => {
                    e.preventDefault();
                    setArrastrando(true);
                  }}
                  onDragLeave={() => setArrastrando(false)}
                  onDrop={(e) => {
                    e.preventDefault();
                    setArrastrando(false);
                    const file = e.dataTransfer.files?.[0];
                    if (file) handleSubirAdjunto(file);
                  }}
                  className={`flex flex-col items-center justify-center gap-1.5 border border-dashed rounded-sm py-5 text-center cursor-pointer transition-colors ${
                    arrastrando
                      ? 'border-brand bg-brand-light/60'
                      : 'border-gray-300 hover:border-brand hover:bg-brand-light/40'
                  }`}
                >
                  <UploadCloud
                    size={20}
                    className={subiendo ? 'text-gray-300 animate-pulse' : 'text-gray-400'}
                  />
                  <span className="text-sm text-gray-600">
                    {subiendo
                      ? 'Subiendo...'
                      : 'Arrastra una foto o PDF aquí, o haz clic para elegir'}
                  </span>
                  <input
                    type="file"
                    accept="image/*,.pdf"
                    onChange={(e) => e.target.files?.[0] && handleSubirAdjunto(e.target.files[0])}
                    disabled={subiendo}
                    className="hidden"
                  />
                </label>
              )}
            </Seccion>
          </div>

          <div className="flex items-center justify-between gap-2 flex-wrap mt-5">
            <button
              onClick={onClose}
              className="flex items-center gap-1.5 text-sm text-gray-500 hover:text-gray-800"
            >
              <ArrowLeft size={15} />
              Volver a gastos
            </button>
            <Button onClick={() => guardarMutation.mutate()} disabled={guardarMutation.isPending}>
              {guardarMutation.isPending ? 'Guardando...' : 'Guardar'}
            </Button>
          </div>
        </>
      )}

      <VistaPreviaAdjunto
        url={vistaPreviaAbierta ? (adjunto?.url ?? null) : null}
        onClose={() => setVistaPreviaAbierta(false)}
      />
    </div>
  );
}
