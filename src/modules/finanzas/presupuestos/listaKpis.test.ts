import { describe, it, expect } from 'vitest';
import {
  calcularKpis,
  cobradoPorPresupuesto,
  cumpleSubfiltro,
  faseCobro,
  paisCodigo,
  type ContextoKpis,
  type PresupuestoLista,
} from './listaKpis';
import type { Linea } from '../lineas';

const p = (
  o: Partial<PresupuestoLista> & { id: string; sin?: number; con?: number },
): PresupuestoLista => ({
  estado: 'Aceptado',
  tipo: 'normal',
  pais: 'Francia',
  tipo_iva: 'TVA_10',
  fecha_validez: null,
  documenso_signing_url: null,
  presupuesto_origen_id: null,
  lineas: [
    { total_sin_iva: o.sin ?? 1000, total_con_iva: o.con ?? 1100, es_incluido: false } as Linea,
  ],
  ...o,
});

const ctx = (o: Partial<ContextoKpis> = {}): ContextoKpis => ({
  hoy: '2026-12-13',
  cobrado: new Map(),
  facturas: [],
  convertidos: new Set(),
  ...o,
});

describe('cobradoPorPresupuesto', () => {
  it('suma los pagos por presupuesto y deja fuera rectificativas y facturas sin presupuesto', () => {
    const m = cobradoPorPresupuesto([
      { monto: '300.10', facturas: { presupuesto_id: 'a', tipo: 'acompte' } },
      { monto: 200, facturas: { presupuesto_id: 'a', tipo: 'normal' } },
      { monto: -50, facturas: { presupuesto_id: 'a', tipo: 'rectificativa' } },
      { monto: 80, facturas: { presupuesto_id: null, tipo: 'normal' } },
    ]);
    expect(m.get('a')).toBe(500.1);
    expect(m.size).toBe(1);
  });
});

describe('faseCobro', () => {
  it('sin cobro, primer cobro y todo cobrado según los pagos', () => {
    const a = p({ id: 'a' });
    expect(faseCobro(a, ctx())).toBe('sin');
    expect(faseCobro(a, ctx({ cobrado: new Map([['a', 330]]) }))).toBe('primer');
    expect(faseCobro(a, ctx({ cobrado: new Map([['a', 1100]]) }))).toBe('pagado');
  });
  it('pagado si ya hay factura final y todas cobradas aunque el total cambie (avenant)', () => {
    const a = p({ id: 'a' });
    const c = ctx({
      cobrado: new Map([['a', 900]]),
      facturas: [
        { presupuesto_id: 'a', tipo: 'acompte', estado_cobro: 'Cobrada', monto_pagado: 300 },
        { presupuesto_id: 'a', tipo: 'normal', estado_cobro: 'Cobrada', monto_pagado: 600 },
      ],
    });
    expect(faseCobro(a, c)).toBe('pagado');
  });
  it('null si no es un normal aceptado', () => {
    expect(faseCobro(p({ id: 'a', estado: 'Pendiente' }), ctx())).toBeNull();
    expect(faseCobro(p({ id: 'a', tipo: 'orientativo' }), ctx())).toBeNull();
  });
});

describe('paisCodigo', () => {
  it('usa el país y, si falta, el tipo de IVA', () => {
    expect(paisCodigo({ pais: 'España', tipo_iva: 'TVA_10' })).toBe('ES');
    expect(paisCodigo({ pais: null, tipo_iva: 'TVA_20' })).toBe('FR');
    expect(paisCodigo({ pais: null, tipo_iva: null })).toBe('ES');
  });
});

describe('calcularKpis', () => {
  it('con «Aceptado» pasa a las fases de cobro y calcula lo que falta', () => {
    const lista = [
      p({ id: 'a' }), // sin cobro: 1100
      p({ id: 'b' }), // primer cobro 330 de 1100
      p({ id: 'c' }), // todo cobrado 1100
      p({ id: 'o', tipo: 'orientativo' }),
    ];
    const c = ctx({
      cobrado: new Map([
        ['b', 330],
        ['c', 1100],
      ]),
    });
    const k = calcularKpis(lista, lista, 'Aceptado', 'FR', c);
    expect(k.tarjetas.map((t) => t.label)).toEqual([
      'Sin primer cobro',
      'Primer cobro recibido',
      'Todo cobrado',
      'Falta por cobrar',
      'Falta factura final',
    ]);
    expect(k.tarjetas.map((t) => t.valor)).toEqual(['1 100 €', '330 €', '1 100 €', '1 870 €', '2']);
    expect(k.tarjetas[4].detalle).toBe('770 € pendiente de cobro');
    expect(k.tarjetas[3].detalle).toBe('43 % cobrado');
    expect(k.nota).toContain('1 orientativo aceptado');
  });

  it('con «Todos» suma solo normales en Aceptado y en espera, y la franja global lleva el recuento por país', () => {
    const lista = [
      p({ id: 'a' }),
      p({ id: 'b', estado: 'Pendiente', pais: 'España', tipo_iva: 'IVA_21', sin: 2000, con: 2420 }),
      p({ id: 'o', estado: 'Pendiente', tipo: 'orientativo', sin: 5000, con: 5000 }),
    ];
    const k = calcularKpis(lista, lista, 'Todos', null, ctx());
    expect(k.tarjetas[0]).toMatchObject({
      label: 'Presupuestos',
      valor: '3',
      detalle: 'FR 2 · ES 1',
    });
    expect(k.tarjetas[1].valor).toBe('1 000 €');
    expect(k.tarjetas[2].valor).toBe('2 000 €');
    expect(k.tarjetas[3]).toMatchObject({ label: 'TVA + IVA prevista', valor: '520 €' });
  });

  it('con «Pendiente» cuenta caducados y los que caducan esta semana', () => {
    const lista = [
      p({ id: 'a', estado: 'Pendiente', fecha_validez: '2026-12-10' }),
      p({ id: 'b', estado: 'Pendiente', fecha_validez: '2026-12-13', documenso_signing_url: 'x' }),
      p({ id: 'c', estado: 'Pendiente', fecha_validez: '2026-12-30' }),
    ];
    const k = calcularKpis(lista, lista, 'Pendiente', 'FR', ctx());
    expect(k.tarjetas.map((t) => t.valor)).toEqual(['3 000 €', '1', '1', '1 de 3']);
  });

  it('con «Rechazado» calcula el porcentaje sobre los enviados (sin borradores)', () => {
    const base = [
      p({ id: 'a', estado: 'Rechazado' }),
      p({ id: 'b', estado: 'Aceptado' }),
      p({ id: 'c', estado: 'Pendiente' }),
      p({ id: 'd', estado: 'Pendiente' }),
      p({ id: 'e', estado: 'Borrador' }),
    ];
    const k = calcularKpis([base[0]], base, 'Rechazado', 'FR', ctx());
    expect(k.tarjetas[2]).toMatchObject({ valor: '25 %', detalle: '1 de 4 enviados' });
  });
});

describe('cumpleSubfiltro', () => {
  it('orientativo por convertir: aceptado y sin presupuesto normal vinculado', () => {
    const o = p({ id: 'o', tipo: 'orientativo' });
    expect(cumpleSubfiltro(o, 'porConvertir', ctx())).toBe(true);
    expect(cumpleSubfiltro(o, 'porConvertir', ctx({ convertidos: new Set(['o']) }))).toBe(false);
  });
});

describe('falta factura final', () => {
  it('con cobro y sin factura final sí; sin cobro, con final u orientativo no', () => {
    const a = p({ id: 'a' });
    const cobrado = new Map([['a', 330]]);
    expect(cumpleSubfiltro(a, 'sinFinal', ctx({ cobrado }))).toBe(true);
    expect(cumpleSubfiltro(a, 'sinFinal', ctx())).toBe(false);
    const conFinal = ctx({
      cobrado,
      facturas: [{ presupuesto_id: 'a', tipo: 'normal', estado_cobro: 'Pendiente', monto_pagado: 0 }],
    });
    expect(cumpleSubfiltro(a, 'sinFinal', conFinal)).toBe(false);
    expect(cumpleSubfiltro(p({ id: 'a', tipo: 'orientativo' }), 'sinFinal', ctx({ cobrado }))).toBe(false);
  });
  it('cuenta también el cobrado entero solo con acomptes', () => {
    const a = p({ id: 'a' });
    const c = ctx({
      cobrado: new Map([['a', 1100]]),
      facturas: [{ presupuesto_id: 'a', tipo: 'acompte', estado_cobro: 'Cobrada', monto_pagado: 1100 }],
    });
    expect(cumpleSubfiltro(a, 'sinFinal', c)).toBe(true);
  });
});
