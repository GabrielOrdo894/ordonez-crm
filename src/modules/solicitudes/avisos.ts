import { normalizarNombre, normalizarTelefono } from '../clientes/types';

// Cálculos puros de la pestaña Avisos, compartidos con la bandeja «Hoy» (2026-12-10) para que las
// dos cuenten exactamente lo mismo. Las consultas que los alimentan viven en consultasAvisos.ts.

export type VisitaRealizada = {
  id: string;
  nombre: string;
  apellidos: string;
  fecha_visita: string | null;
  email: string | null;
  telefono: string | null;
  idioma: string | null;
  contacto: string | null;
};

export type PresupuestoAviso = {
  id: string;
  numero: string | null;
  cliente_nombre: string | null;
  estado: string;
  visita_id: string | null;
  created_at: string;
  fecha_validez: string | null;
};

export type SolicitudDescartada = {
  id: string;
  nombre: string | null;
  email: string | null;
  telefono: string | null;
  created_at: string;
  visita_id: string | null;
  estado: string;
};

// Visita Realizada sin ningún presupuesto no-Borrador vinculado — un borrador ya creado para esa
// visita no cuenta como "enviado". Se excluyen las visitas cuya solicitud de origen se cerró (No
// concretada/Rechazada), por visita_id o por contacto (teléfono, email o nombre único).
export function visitasSinPresupuestoEnviado(
  visitas: VisitaRealizada[],
  presupuestos: PresupuestoAviso[],
  descartadas: SolicitudDescartada[],
): VisitaRealizada[] {
  const conPresupuesto = new Set(
    presupuestos.filter((p) => p.estado !== 'Borrador' && p.visita_id).map((p) => p.visita_id as string),
  );
  const emails = new Set(descartadas.map((s) => s.email?.trim().toLowerCase()).filter((e): e is string => !!e));
  const telefonos = new Set(
    descartadas.map((s) => (s.telefono ? normalizarTelefono(s.telefono) : '')).filter((t) => t.length > 0),
  );
  const nombresTodos = descartadas.map((s) => (s.nombre ? normalizarNombre(s.nombre) : ''));
  const nombres = new Set(nombresTodos.filter((n) => n.length > 0 && nombresTodos.filter((o) => o === n).length === 1));
  const visitaIds = new Set(descartadas.map((s) => s.visita_id).filter((id): id is string => !!id));
  return visitas.filter((v) => {
    if (conPresupuesto.has(v.id)) return false;
    if (visitaIds.has(v.id)) return false;
    if (v.email && emails.has(v.email.trim().toLowerCase())) return false;
    if (v.telefono && telefonos.has(normalizarTelefono(v.telefono))) return false;
    if (nombres.has(normalizarNombre(`${v.nombre} ${v.apellidos}`))) return false;
    return true;
  });
}

// Presupuestos enviados (Pendiente) cuya validez ya pasó o termina en `dias` días o menos.
export function presupuestosPorCaducar(presupuestos: PresupuestoAviso[], limiteIso: string): PresupuestoAviso[] {
  return presupuestos.filter((p) => p.estado === 'Pendiente' && !!p.fecha_validez && p.fecha_validez <= limiteIso);
}
