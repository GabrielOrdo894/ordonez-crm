import { describe, expect, it, vi } from 'vitest';
import type { EventoEmbudo } from './embudo';

vi.mock('../../lib/supabase', () => ({ supabase: {} }));

const { calcularEmbudo, canalDeFuente, conversionPorCanal, diasMediosEntre, mapaPresupuestoSolicitud } = await import('./embudo');

const ev = (etapa: EventoEmbudo['etapa'], dia: string, s: string | null, p: string | null = null): EventoEmbudo => ({
  etapa,
  solicitud_id: s,
  presupuesto_id: p,
  created_at: `2026-12-${dia}T10:00:00Z`,
  fuente: null,
});

const eventos: EventoEmbudo[] = [
  ev('solicitud_entrada', '01', 's1'),
  ev('visita_agendada', '03', 's1'),
  ev('solicitud_vinculada_presupuesto', '05', 's1', 'p1'),
  ev('presupuesto_enviado', '05', null, 'p1'),
  ev('presupuesto_aceptado', '09', null, 'p1'),
  ev('solicitud_entrada', '02', 's2'),
  ev('visita_agendada', '08', 's2'),
  ev('solicitud_entrada', '02', 's3'),
  ev('presupuesto_enviado', '04', null, 'po'),
];

describe('calcularEmbudo', () => {
  it('cuenta las etapas y oculta las opcionales sin eventos', () => {
    const r = calcularEmbudo(eventos, new Set(['po']));
    expect(r.map((e) => e.etapa)).toEqual([
      'solicitud_entrada',
      'visita_agendada',
      'presupuesto_enviado',
      'presupuesto_aceptado',
      'primer_acompte_cobrado',
      'factura_final_cobrada',
    ]);
    expect(r[0].count).toBe(3);
    expect(r[1]).toMatchObject({ count: 2, pct: 67, diasMedios: 4 });
    // El orientativo «po» no cuenta.
    expect(r[2]).toMatchObject({ count: 1, diasMedios: 2 });
    expect(r[3]).toMatchObject({ count: 1, diasMedios: 4 });
  });
  it('muestra firmado si hay alguno', () => {
    const r = calcularEmbudo([...eventos, ev('presupuesto_firmado', '10', null, 'p1')]);
    expect(r.map((e) => e.etapa)).toContain('presupuesto_firmado');
  });
});

describe('diasMediosEntre', () => {
  it('usa el vínculo de solicitudes.presupuesto_vinculado_id', () => {
    const lista = [ev('solicitud_entrada', '01', 's9'), ev('presupuesto_enviado', '11', null, 'p9')];
    const mapa = mapaPresupuestoSolicitud(lista, [{ id: 's9', presupuesto_vinculado_id: 'p9' }]);
    expect(diasMediosEntre(lista, 'solicitud_entrada', 'presupuesto_enviado', mapa)).toBe(10);
  });
});

describe('canalDeFuente', () => {
  it('agrupa las fuentes en canales', () => {
    expect(canalDeFuente('web_wordpress')).toBe('web');
    expect(canalDeFuente('asistente_web_fr')).toBe('asistente');
    expect(canalDeFuente('email_directo')).toBe('email_directo');
    expect(canalDeFuente('costabath')).toBe('filiales');
    expect(canalDeFuente('whatsapp')).toBe('whatsapp_llamada');
    expect(canalDeFuente(null)).toBe('otro');
  });
});

describe('conversionPorCanal', () => {
  it('calcula la conversión a aceptado por canal', () => {
    const fuentes = new Map([
      ['s1', 'web_wordpress'],
      ['s2', 'web_emailjs'],
      ['s3', 'whatsapp'],
    ]);
    const r = conversionPorCanal(eventos, fuentes, new Set(['po']));
    expect(r).toEqual([
      { canal: 'web', entradas: 2, visitas: 2, enviados: 1, aceptados: 1, conversion: 50 },
      { canal: 'whatsapp_llamada', entradas: 1, visitas: 0, enviados: 0, aceptados: 0, conversion: 0 },
    ]);
  });
});
