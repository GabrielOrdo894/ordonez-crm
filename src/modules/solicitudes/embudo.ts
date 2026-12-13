import { contarUnicosEnFunnel, type EtapaFunnel } from '../../lib/funnelTracking';

// Embudo completo y por canal de la pantalla de Solicitudes (2026-12-10). Cálculos puros sobre
// funnel_eventos; los presupuestos orientativos se excluyen igual que en contarUnicosEnFunnel.

export type EventoEmbudo = {
  etapa: EtapaFunnel;
  solicitud_id: string | null;
  presupuesto_id: string | null;
  created_at: string;
  fuente: string | null;
};

// Recorrido completo. Las etapas opcionales (firmado, obra finalizada, factura cobrada) solo se
// muestran si hay algún evento registrado en el período: dependen de pasos que no siempre se hacen
// (firma por Documenso, marcar la obra Finalizada en Planning), y un escalón vacío por falta de
// registro rompería la lectura del embudo.
export const ETAPAS_EMBUDO_COMPLETO: EtapaFunnel[] = [
  'solicitud_entrada',
  'visita_agendada',
  'presupuesto_enviado',
  'presupuesto_aceptado',
  'presupuesto_firmado',
  'primer_acompte_cobrado',
  'obra_finalizada',
  'factura_cobrada',
  'factura_final_cobrada',
];

const ETAPAS_OPCIONALES = new Set<EtapaFunnel>(['presupuesto_firmado', 'obra_finalizada', 'factura_cobrada']);

export type EscalonEmbudo = { etapa: EtapaFunnel; count: number; pct: number; diasMedios: number | null };

// Clave del cliente para seguir su recorrido: la solicitud; los eventos de presupuesto se asignan a
// su solicitud por el vínculo (evento con ambos ids o solicitudes.presupuesto_vinculado_id).
export function mapaPresupuestoSolicitud(
  eventos: Pick<EventoEmbudo, 'solicitud_id' | 'presupuesto_id'>[],
  vinculos: { id: string; presupuesto_vinculado_id: string | null }[] = [],
): Map<string, string> {
  const mapa = new Map<string, string>();
  for (const v of vinculos) if (v.presupuesto_vinculado_id) mapa.set(v.presupuesto_vinculado_id, v.id);
  for (const e of eventos) if (e.solicitud_id && e.presupuesto_id && !mapa.has(e.presupuesto_id)) mapa.set(e.presupuesto_id, e.solicitud_id);
  return mapa;
}

function claveCliente(e: Pick<EventoEmbudo, 'solicitud_id' | 'presupuesto_id'>, mapa: Map<string, string>): string | null {
  if (e.solicitud_id) return e.solicitud_id;
  if (e.presupuesto_id) return mapa.get(e.presupuesto_id) ?? `p:${e.presupuesto_id}`;
  return null;
}

// Primera fecha de cada etapa por cliente.
function primerasFechas(eventos: EventoEmbudo[], mapa: Map<string, string>, excluir?: Set<string>) {
  const porCliente = new Map<string, Map<EtapaFunnel, number>>();
  for (const e of eventos) {
    if (excluir && e.presupuesto_id && excluir.has(e.presupuesto_id)) continue;
    const clave = claveCliente(e, mapa);
    if (!clave) continue;
    const t = Date.parse(e.created_at);
    if (Number.isNaN(t)) continue;
    const etapas = porCliente.get(clave) ?? new Map<EtapaFunnel, number>();
    const previa = etapas.get(e.etapa);
    if (previa === undefined || t < previa) etapas.set(e.etapa, t);
    porCliente.set(clave, etapas);
  }
  return porCliente;
}

// Media en días entre dos etapas, solo con los clientes que tienen las dos (y en orden).
export function diasMediosEntre(
  eventos: EventoEmbudo[],
  desde: EtapaFunnel,
  hasta: EtapaFunnel,
  mapa: Map<string, string>,
  excluir?: Set<string>,
): number | null {
  const difs: number[] = [];
  for (const etapas of primerasFechas(eventos, mapa, excluir).values()) {
    const a = etapas.get(desde);
    const b = etapas.get(hasta);
    if (a !== undefined && b !== undefined && b >= a) difs.push((b - a) / 86_400_000);
  }
  if (difs.length === 0) return null;
  return Math.round((difs.reduce((s, d) => s + d, 0) / difs.length) * 10) / 10;
}

export function calcularEmbudo(
  eventos: EventoEmbudo[],
  excluir?: Set<string>,
  vinculos: { id: string; presupuesto_vinculado_id: string | null }[] = [],
): EscalonEmbudo[] {
  const mapa = mapaPresupuestoSolicitud(eventos, vinculos);
  const total = contarUnicosEnFunnel(eventos, 'solicitud_entrada');
  const escalones = ETAPAS_EMBUDO_COMPLETO.map((etapa) => ({ etapa, count: contarUnicosEnFunnel(eventos, etapa, excluir) })).filter(
    (e) => !ETAPAS_OPCIONALES.has(e.etapa) || e.count > 0,
  );
  return escalones.map((e, i) => ({
    ...e,
    pct: total > 0 ? Math.round((e.count / total) * 100) : 0,
    diasMedios: i === 0 ? null : diasMediosEntre(eventos, escalones[i - 1].etapa, e.etapa, mapa, excluir),
  }));
}

// Canal comercial a partir de solicitudes.fuente.
export type Canal = 'web' | 'asistente' | 'email_directo' | 'filiales' | 'whatsapp_llamada' | 'manual' | 'otro';

export const ETIQUETA_CANAL: Record<Canal, string> = {
  web: 'Web (formularios)',
  asistente: 'Asistente web',
  email_directo: 'Email directo',
  filiales: 'Webs filiales',
  whatsapp_llamada: 'WhatsApp / llamada / SMS',
  manual: 'Añadidas a mano',
  otro: 'Otros',
};

const FUENTES_WEB = new Set([
  'landbot',
  'web_wordpress',
  'web_emailjs',
  'calculadora_bano',
  'calculadora_general',
  'pdf_bano_4m2',
  'foto_web',
  'estimador_plazos',
  'pagina_contacto',
  'pagina_proyecto',
]);

export function canalDeFuente(fuente: string | null | undefined): Canal {
  if (!fuente) return 'otro';
  if (FUENTES_WEB.has(fuente)) return 'web';
  if (fuente.startsWith('asistente_web')) return 'asistente';
  if (fuente === 'email_directo') return 'email_directo';
  if (fuente === 'ordonezfachadas' || fuente === 'costabath' || fuente === 'ordonezstudio') return 'filiales';
  if (fuente === 'whatsapp' || fuente === 'llamada' || fuente === 'sms') return 'whatsapp_llamada';
  if (fuente === 'manual') return 'manual';
  return 'otro';
}

export type ConversionCanal = {
  canal: Canal;
  entradas: number;
  visitas: number;
  enviados: number;
  aceptados: number;
  conversion: number;
};

// Conversión por canal: cuántos clientes de cada canal entraron, llegaron a visita, recibieron
// presupuesto y lo aceptaron. El canal sale de la fuente de la solicitud (`fuentes`, id → fuente);
// si no se conoce, de la fuente anotada en el propio evento.
export function conversionPorCanal(
  eventos: EventoEmbudo[],
  fuentes: Map<string, string>,
  excluir?: Set<string>,
  vinculos: { id: string; presupuesto_vinculado_id: string | null }[] = [],
): ConversionCanal[] {
  const mapa = mapaPresupuestoSolicitud(eventos, vinculos);
  const canalPorCliente = new Map<string, Canal>();
  for (const e of eventos) {
    const clave = claveCliente(e, mapa);
    if (!clave || canalPorCliente.has(clave)) continue;
    const fuente = (clave.startsWith('p:') ? null : fuentes.get(clave)) ?? e.fuente;
    if (fuente) canalPorCliente.set(clave, canalDeFuente(fuente));
  }
  const porCliente = primerasFechas(eventos, mapa, excluir);
  const filas = new Map<Canal, ConversionCanal>();
  for (const [clave, etapas] of porCliente) {
    if (!etapas.has('solicitud_entrada')) continue;
    const canal = canalPorCliente.get(clave) ?? 'otro';
    const fila = filas.get(canal) ?? { canal, entradas: 0, visitas: 0, enviados: 0, aceptados: 0, conversion: 0 };
    fila.entradas += 1;
    if (etapas.has('visita_agendada')) fila.visitas += 1;
    if (etapas.has('presupuesto_enviado')) fila.enviados += 1;
    if (etapas.has('presupuesto_aceptado')) fila.aceptados += 1;
    filas.set(canal, fila);
  }
  return [...filas.values()]
    .map((f) => ({ ...f, conversion: f.entradas > 0 ? Math.round((f.aceptados / f.entradas) * 100) : 0 }))
    .sort((a, b) => b.entradas - a.entradas);
}
