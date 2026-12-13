import { supabase } from '../../lib/supabase';
import { calcularKmIdaYVuelta } from '../../lib/calcularKmIdaYVuelta';
import { insertarGastoKilometricoPendiente } from '../../lib/gastoKilometrico';
import type { NuevoGasto } from '../finanzas/gastos/types';
import { abrirOCrearFichaGaleria, cargarObrasDisponibles, type ObraGaleria } from '../galeria/obras';
import { errorDeCupo, guardarFotos, siguienteOrden, subirArchivo, borrarArchivos, MAX_FOTOS_PROYECTO } from '../galeria/media';
import type { FotoGaleria, TipoFoto } from '../galeria/types';
import { cargarEntidad } from '../../lib/pdfEmpresa';
import { sincronizarPipelineCliente } from '../../lib/pipelineSync';
import { insertarPresupuestoNuevo } from '../finanzas/presupuestos/crearPresupuesto';
import { congelarVersion, sincronizarTraduccionVersion } from '../finanzas/presupuestos/versionesAcciones';
import {
  esErrorDeRed,
  listarPendientes,
  marcarError,
  mensajeError,
  quitarPendiente,
  type ArchivoPendiente,
  type EnvioKm,
  type EnvioPresupuesto,
  type Pendiente,
} from './colaOffline';

// Envíos de la pantalla de acciones rápidas — los usan tanto el envío directo (con cobertura) como
// la cola sin conexión (colaOffline.ts), para que lo que llega a Gastos/Galería sea idéntico.

type GoogleGeocodingWindow = {
  google?: {
    maps?: {
      importLibrary: (libreria: string) => Promise<{
        Geocoder: new () => {
          geocode: (peticion: { location: { lat: number; lng: number } }) => Promise<{ results: { formatted_address: string }[] }>;
        };
      }>;
    };
  };
};

export async function direccionDesdeCoordenadas(lat: number, lng: number): Promise<string | null> {
  const google = (window as unknown as GoogleGeocodingWindow).google;
  if (!google?.maps?.importLibrary) return null;
  try {
    const { Geocoder } = await google.maps.importLibrary('geocoding');
    const { results } = await new Geocoder().geocode({ location: { lat, lng } });
    return results[0]?.formatted_address ?? null;
  } catch {
    return null;
  }
}

// ---- Kilometraje -------------------------------------------------------------------------------

// `idEnvio`: id del envío de la cola offline, usado como id del gasto (y de su justificante) para que
// un reintento no duplique nada si el primer intento llegó a guardarse (auditoría 2026-10-01).
export async function enviarKm(envio: EnvioKm, idEnvio?: string): Promise<void> {
  // Registrado sin conexión: dirección y km se calculan ahora, con las coordenadas de entonces.
  const [direccion, km] = await Promise.all([
    envio.direccion ?? direccionDesdeCoordenadas(envio.lat, envio.lng),
    envio.km ?? calcularKmIdaYVuelta({ lat: envio.lat, lng: envio.lng }),
  ]);
  if (envio.visitaId) {
    const { data: existente, error } = await supabase.from('gastos').select('id').eq('visita_id', envio.visitaId).limit(1);
    if (error) throw error;
    if (existente && existente.length > 0) {
      if (idEnvio && existente[0].id === idEnvio) return; // reintento del mismo envío
      throw new Error('Esta visita ya tiene un gasto de kilometraje registrado');
    }
  }
  await insertarGastoKilometricoPendiente({
    fecha: envio.fecha,
    etiqueta: envio.etiquetaVisita ?? direccion ?? `${envio.lat.toFixed(5)}, ${envio.lng.toFixed(5)}`,
    km,
    visitaId: envio.visitaId,
    id: idEnvio,
  });
}

// ---- Foto de ticket → gasto pendiente de completar ---------------------------------------------

// Mismo bucket privado y misma convención de path que GastoForm.tsx (gastos/<uuid>.<ext>). El gasto
// se crea 'pendiente' sin importe ni cuenta — se completa desde Gastos en el ordenador, y hasta que
// se confirma no genera asiento contable (igual que el kilometraje automático).
export async function enviarTicket(
  { fecha, nota, foto }: { fecha: string; nota: string; foto: ArchivoPendiente },
  idEnvio?: string,
): Promise<void> {
  const extension = foto.nombre.split('.').pop() ?? 'jpg';
  const idGasto = idEnvio ?? crypto.randomUUID();
  const path = `gastos/${idGasto}.${extension}`;
  // upsert: un reintento sobrescribe el mismo fichero en vez de dejar otro huérfano.
  const { error: errorSubida } = await supabase.storage
    .from('justificantes')
    .upload(path, foto.archivo, { contentType: foto.mime, upsert: !!idEnvio });
  if (errorSubida) throw errorSubida;

  const nuevo: NuevoGasto = {
    fecha,
    descripcion: `Ticket pendiente de completar${nota.trim() ? ` — ${nota.trim()}` : ''} (foto desde el móvil)`,
    categoria: null,
    proveedor: null,
    proveedor_id: null,
    importe_base: 0,
    tipo_iva: null,
    importe_iva: 0,
    pais: 'Francia', // todos los gastos van a la EURL francesa (decisión de Gabriel 2026-09-26)
    cuenta_contable: null,
    visita_id: null,
    adjunto_url: path,
    adjunto_nombre: foto.nombre,
    adjunto_tipo: foto.mime,
    num_factura_proveedor: null,
    inmovilizado_id: null,
    km: null,
    vehiculo_cv: null,
    estado_gasto: 'pendiente',
  };
  const { error } = await supabase.from('gastos').insert({ ...nuevo, id: idGasto });
  if (error && idEnvio && error.code === '23505') return; // ya guardado en un intento anterior
  if (error) {
    // El gasto no se creó: no dejar el fichero huérfano en el bucket (best-effort).
    const { error: errorBorrado } = await supabase.storage.from('justificantes').remove([path]);
    if (errorBorrado) console.warn('No se pudo borrar el justificante huérfano:', errorBorrado.message);
    throw error;
  }
}

// ---- Fotos de obra → galería -------------------------------------------------------------------

export { MAX_FOTOS_PROYECTO };

// Mismo flujo que la ficha de obra de la galería (galeria/media.ts): ficha creada al vuelo si la obra
// no la tiene todavía (abrirOCrearFichaGaleria, sin duplicados), original + miniatura al bucket
// `galeria`, y las fotos nuevas se añaden al final de su categoría con escritura optimista.
export async function enviarFotosObra({ obra, tipoFoto, fotos }: { obra: ObraGaleria; tipoFoto: TipoFoto; fotos: ArchivoPendiente[] }) {
  const galeriaId = await abrirOCrearFichaGaleria(obra);
  const { data: proyecto, error: errorProyecto } = await supabase.from('galeria').select('fotos').eq('id', galeriaId).single();
  if (errorProyecto) throw errorProyecto;
  const actuales = (proyecto?.fotos ?? []) as FotoGaleria[];
  const cupo = errorDeCupo(actuales, fotos.length);
  if (cupo) throw new Error(cupo);
  let orden = siguienteOrden(actuales, tipoFoto);
  const nuevas: FotoGaleria[] = [];
  for (const foto of fotos) {
    nuevas.push(await subirArchivo(galeriaId, foto, tipoFoto, orden));
    orden += 1;
  }
  try {
    await guardarFotos(galeriaId, null, (fotos) => {
      const cupoAhora = errorDeCupo(fotos, nuevas.length);
      if (cupoAhora) throw new Error(cupoAhora);
      let ord = siguienteOrden(fotos, tipoFoto);
      return [...fotos, ...nuevas.map((n) => ({ ...n, orden: ord++ }))];
    });
  } catch (err) {
    await borrarArchivos(nuevas); // no dejar archivos sin ficha
    throw err;
  }
  return { galeriaId, subidas: nuevas.length };
}

// ---- Presupuesto en borrador (creador móvil) ---------------------------------------------------

export type ResultadoPresupuesto = { id: string; numero: string | null; avisos: string[] };

// Mismo alta que el CRM (insertarPresupuestoNuevo: número de la serie, nota, eventos y embudo) y la
// versión V1, con su entrada de «origen» en el registro del presupuesto. Nunca genera enlace de
// Documenso ni envía nada al cliente: queda en Borrador para revisarlo en el CRM. Los pasos que van
// detrás del alta no deshacen el presupuesto si fallan: vuelven como avisos.
export async function enviarPresupuesto(envio: EnvioPresupuesto): Promise<ResultadoPresupuesto> {
  const { data: existente, error: errorExiste } = await supabase
    .from('presupuestos')
    .select('id, numero')
    .eq('id', envio.idPresupuesto)
    .maybeSingle();
  if (errorExiste) throw errorExiste;
  if (existente) return { id: existente.id, numero: existente.numero, avisos: [] }; // reintento ya guardado

  // Datos bancarios de la entidad del país, como los rellena PresupuestoForm (copia para el documento).
  let nuevo = envio.nuevo;
  if (!nuevo.banco_iban && !nuevo.banco_titular) {
    const { entidad } = await cargarEntidad(nuevo.pais ?? 'España');
    nuevo = {
      ...nuevo,
      banco_titular: entidad.nombre_titular || null,
      banco_nombre: entidad.banco || null,
      banco_iban: entidad.iban || null,
      banco_bic: entidad.bic || null,
    };
  }
  const p = await insertarPresupuestoNuevo(nuevo, { autor: envio.autor, id: envio.idPresupuesto });
  const avisos: string[] = [];
  const paso = async (texto: string, accion: () => Promise<unknown>) => {
    try {
      await accion();
    } catch (err) {
      avisos.push(`${texto} (${mensajeError(err)})`);
    }
  };
  await paso('No se pudo guardar la versión V1', () =>
    congelarVersion(p.id, { etiqueta: 'V1', motivo: 'Versión inicial', autor: envio.autor }),
  );
  await paso('No se pudo anotar el origen en el registro', async () => {
    const { error } = await supabase.from('presupuesto_registro').insert({
      presupuesto_id: p.id,
      tipo: 'origen',
      titulo: 'Creado desde el móvil',
      detalle: `Borrador creado en la app móvil del CRM (/rapido) por ${envio.autor}. Pendiente de revisar en el CRM antes de enviarlo.`,
      autor: envio.autor,
    });
    if (error) throw error;
  });
  // Traducción interna de las obras en Francia, como al guardar desde el CRM (best-effort).
  if (p.pais === 'Francia' && p.lineas.length > 0) {
    await paso('No se pudo generar la traducción interna', async () => {
      const { data, error } = await supabase.functions.invoke('traducir-presupuesto', { body: { id: p.id } });
      if (error) throw error;
      if (data?.error) throw new Error(data.error);
      await sincronizarTraduccionVersion(p.id);
    });
  }
  await paso('No se pudo actualizar el pipeline del cliente', () => sincronizarPipelineCliente(p.cliente_tel));
  return { id: p.id, numero: p.numero, avisos };
}

// ---- Envío de la cola --------------------------------------------------------------------------

async function enviarPendiente(p: Pendiente): Promise<void> {
  if (p.tipo === 'km') return enviarKm(p, p.id);
  if (p.tipo === 'ticket') return enviarTicket(p, p.id);
  if (p.tipo === 'presupuesto') {
    await enviarPresupuesto(p);
    return;
  }
  // La obra se vuelve a leer ahora: si mientras tanto se le creó la ficha de galería, se usa esa
  // (con la copia guardada en el móvil se crearía otra ficha duplicada).
  const obra = (await cargarObrasDisponibles()).find((o) => o.clave === p.obraClave);
  if (!obra) throw new Error(`La obra "${p.obraNombre}" ya no está disponible en el CRM`);
  await enviarFotosObra({ obra, tipoFoto: p.tipoFoto as TipoFoto, fotos: p.fotos });
}

let enviando = false;

/** Envía todo lo pendiente, en orden. Se para al primer fallo de red (se reintentará al volver la
 * cobertura); un error de datos se guarda en el propio envío y se sigue con el resto. */
export async function procesarCola(): Promise<{ enviados: number; conError: number } | null> {
  // Una sola pestaña a la vez (la app instalada y el navegador comparten la cola de IndexedDB): el
  // candado `enviando` solo protegía dentro de la misma pestaña.
  if (typeof navigator !== 'undefined' && navigator.locks) {
    return navigator.locks.request('crm-cola-rapido', { ifAvailable: true }, (lock) => (lock ? procesarColaEnEstaPestana() : null));
  }
  return procesarColaEnEstaPestana();
}

async function procesarColaEnEstaPestana(): Promise<{ enviados: number; conError: number } | null> {
  if (enviando) return null;
  enviando = true;
  let enviados = 0;
  let conError = 0;
  try {
    for (const p of await listarPendientes()) {
      try {
        await enviarPendiente(p);
        await quitarPendiente(p.id);
        enviados += 1;
      } catch (err) {
        if (esErrorDeRed(err)) break;
        conError += 1;
        await marcarError(p, mensajeError(err));
      }
    }
  } finally {
    enviando = false;
  }
  return { enviados, conError };
}
