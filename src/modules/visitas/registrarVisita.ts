import { supabase } from '../../lib/supabase';
import { notaSistema } from '../../lib/notaSistema';
import {
  crearSolicitudParaVisita,
  registrarEventoFunnel,
  vincularSolicitudPorVisita,
} from '../../lib/funnelTracking';
import { sincronizarGoogleCalendarVisita } from '../../lib/googleCalendar';
import { crearGastoKilometricoPendiente } from '../../lib/gastoKilometrico';
import type { NuevaVisita, Visita } from './types';

/**
 * Alta de una visita con todo lo que cuelga de ella: Google Calendar, aviso al equipo y confirmación al
 * cliente (notificar-visita), nota del sistema, solicitud y embudo, y kilometraje si ya está Realizada.
 * La usan VisitaForm y la app del móvil. Solo lanza si no se pudo guardar la visita; lo demás vuelve
 * como avisos, porque la visita ya existe.
 *
 * `id` (móvil): id generado en el teléfono. Si se corta la red después de guardar y se reintenta, la
 * visita ya existe con ese id y se sigue desde ahí, sin duplicarla ni repetir el aviso.
 */
export async function registrarVisita({
  nueva,
  autor,
  solicitudId,
  id,
}: {
  nueva: NuevaVisita;
  autor: string;
  solicitudId?: string;
  id?: string;
}): Promise<{ visita: Visita; avisos: string[] }> {
  const avisos: string[] = [];
  const { data: creada, error } = await supabase
    .from('visitas')
    .insert((id ? { ...nueva, id } : nueva) as NuevaVisita)
    .select()
    .single();
  let visita = creada as Visita | null;
  const esReintento = !!error && !!id && error.code === '23505';
  if (esReintento) {
    // Con lo que hay ahora en el formulario: se pudo corregir algo entre los dos intentos.
    const datos: Partial<NuevaVisita> = { ...nueva };
    delete datos.google_event_id;
    const { data: existente, error: errorRetomar } = await supabase
      .from('visitas')
      .update(datos)
      .eq('id', id)
      .select()
      .single();
    if (errorRetomar) throw errorRetomar;
    visita = existente as Visita;
  } else if (error) throw error;
  if (!visita) throw new Error('No se pudo guardar la visita');

  // Con await: si el usuario reabría la visita antes de que se guardara google_event_id, se
  // creaba un segundo evento. Una visita apuntada ya como Realizada (a posteriori) no avisa al
  // equipo de una "visita agendada".
  avisos.push(
    ...(await sincronizarGoogleCalendarVisita({
      visitaId: visita.id,
      googleEventId: visita.google_event_id,
      visita,
      notificar: visita.estado !== 'Realizada' && !visita.aviso_enviado_en,
    })),
  );
  try {
    await notaSistema(visita.id, `Visita registrada por ${autor}`);
  } catch (err) {
    avisos.push(
      `Visita registrada, pero no se pudo anotar en el historial: ${(err as Error).message}`,
    );
  }

  // Si la visita viene de "Crear visita desde esta solicitud", enlaza de vuelta solicitudes.visita_id
  // y registra el evento de funnel — permite medir cuánto tarda una solicitud en convertirse en visita
  // agendada (2026-08-26). Un fallo aquí no debe tumbar la visita ya creada.
  try {
    if (solicitudId) {
      // Crear una visita desde una solicitud es su camino de aceptación normal (petición de
      // Gabriel 2026-09-15) — se marca Aceptada aquí mismo, sin esperar a ningún paso manual.
      const { error: errorEnlace } = await supabase
        .from('solicitudes')
        .update({ visita_id: visita.id, estado: 'Aceptada' })
        .eq('id', solicitudId);
      if (errorEnlace)
        avisos.push(`No se pudo enlazar la solicitud con la visita: ${errorEnlace.message}`);
      // "Visita agendada" solo cuenta visitas con fecha_visita rellena — misma regla que el KPI
      // "Total visitas" de VisitasPage.tsx (hallazgo real, 2026-09-20).
      if (visita.fecha_visita) await registrarEventoFunnel('visita_agendada', { solicitudId });
    } else {
      // Visita creada buscando el cliente directamente (la vía más habitual) — intenta el mismo
      // enlace por teléfono/email/nombre completo, para que "Visita agendada" del embudo no se quede
      // corto solo por no haber pasado por el botón de la solicitud (hallazgo real, 2026-09-16).
      const enlace = await vincularSolicitudPorVisita(
        visita.id,
        {
          telefono: visita.telefono,
          email: visita.email,
          nombre: `${visita.nombre} ${visita.apellidos}`.trim(),
        },
        visita.fecha_visita,
      );
      // Cliente sin ninguna solicitud (WhatsApp, llamada, visitas de Ricardo…): se le crea una ya
      // Aceptada para que cuente en el embudo (decisión de Gabriel 2026-10-20).
      if (enlace === 'sin_coincidencia') await crearSolicitudParaVisita(visita);
    }
  } catch (err) {
    avisos.push(
      `Visita registrada, pero no se pudo crear o enlazar su solicitud: ${(err as Error).message}`,
    );
  }

  // Una visita que se registra ya como Realizada (p. ej. las de Ricardo apuntadas a posteriori)
  // nunca generaba su gasto de kilometraje (auditoría 2026-09-26, 5 visitas afectadas desde el 17/08).
  if (visita.estado === 'Realizada') {
    try {
      await crearGastoKilometricoPendiente(visita);
    } catch (err) {
      avisos.push(`No se pudo generar el gasto de kilometraje: ${(err as Error).message}`);
    }
  }
  return { visita, avisos };
}
