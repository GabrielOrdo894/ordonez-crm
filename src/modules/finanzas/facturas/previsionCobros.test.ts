import { describe, it, expect } from 'vitest';
import { calcularLinea, lineaVacia } from '../lineas';
import { calcularPrevision, lunesDe, saldosPendientes, type FacturaPrevision } from './previsionCobros';

const lineas = (totalSinIva: number) => [calcularLinea({ ...lineaVacia(), cantidad: 1, precio_unit: totalSinIva }, 0)];

function factura(id: string, total: number, extra: Partial<FacturaPrevision> = {}): FacturaPrevision {
  return {
    id,
    numero: id,
    tipo: 'normal',
    cliente_nombre: 'Cliente',
    presupuesto_id: null,
    factura_original_id: null,
    fecha_factura: '2026-12-01',
    fecha_vence: '2026-12-15',
    lineas: lineas(total),
    ...extra,
  };
}

const HOY = '2026-12-10'; // jueves

describe('previsión de cobros', () => {
  it('lunesDe devuelve el lunes de la semana', () => {
    expect(lunesDe('2026-12-10')).toBe('2026-12-07');
    expect(lunesDe('2026-12-07')).toBe('2026-12-07');
    expect(lunesDe('2026-12-13')).toBe('2026-12-07');
  });

  it('usa el saldo real: total − cobros no anulados − rectificativas', () => {
    const facturas = [
      factura('F1', 1000),
      factura('R1', -200, { tipo: 'rectificativa', factura_original_id: 'F1' }),
      factura('F2', 500),
    ];
    const saldos = saldosPendientes(facturas, [
      { factura_id: 'F1', monto: 300 },
      { factura_id: 'F2', monto: 500 },
    ]);
    expect(saldos.get('F1')).toBe(500);
    expect(saldos.has('F2')).toBe(false);
    expect(saldos.has('R1')).toBe(false);
  });

  it('un reembolso de la rectificativa no deja saldo pendiente', () => {
    const facturas = [factura('F1', 1000), factura('R1', -1000, { tipo: 'rectificativa', factura_original_id: 'F1' })];
    const saldos = saldosPendientes(facturas, [
      { factura_id: 'F1', monto: 1000 },
      { factura_id: 'R1', monto: -1000 },
    ]);
    expect(saldos.size).toBe(0);
  });

  it('excluye eliminadas y estructura_anterior, y separa lo atrasado', () => {
    const p = calcularPrevision(
      [
        factura('F1', 100, { fecha_vence: '2026-12-01' }),
        factura('F2', 200, { fecha_vence: '2026-12-15' }),
        factura('F3', 300, { eliminado_en: '2026-12-02T00:00:00Z' }),
        factura('F4', 400, { estructura_anterior: true }),
        factura('F5', 500, { fecha_vence: '2027-06-01' }),
      ],
      [],
      [],
      HOY,
    );
    expect(p.atrasado.map((c) => c.id)).toEqual(['F1']);
    expect(p.totalAtrasado).toBe(100);
    expect(p.semanas[0].inicio).toBe('2026-12-07');
    expect(p.semanas[1].cobros.map((c) => c.id)).toEqual(['F2']);
    expect(p.total).toBe(300);
    expect(p.semanas[p.semanas.length - 1].fin >= '2027-03-10').toBe(true);
  });

  it('añade los plazos con fecha prevista aún sin factura', () => {
    const presupuesto = {
      id: 'P1',
      numero: 'P-1',
      cliente_nombre: 'Cliente',
      estado: 'Aceptado',
      tipo: 'normal',
      avenant_de_id: null,
      plan_pago: [
        { concepto: 'Inicio', porcentaje: 50, importe: 5000, fecha_prevista: '2026-12-01' },
        { concepto: 'Mitad', porcentaje: 30, importe: 3000, fecha_prevista: '2027-01-12' },
        { concepto: 'Final', porcentaje: 20, importe: 2000, fecha_prevista: null },
      ],
    };
    const acompte = factura('AC1', 5000, { tipo: 'acompte', presupuesto_id: 'P1', fecha_vence: '2026-12-08' });
    const p = calcularPrevision([acompte], [{ factura_id: 'AC1', monto: 5000 }], [presupuesto], HOY);
    const todos = p.semanas.flatMap((s) => s.cobros);
    expect(todos).toHaveLength(1);
    expect(todos[0]).toMatchObject({ origen: 'plazo', importe: 3000, fecha: '2027-01-12' });
    expect(p.atrasado).toHaveLength(0);
    // Presupuesto rechazado: nada.
    expect(calcularPrevision([], [], [{ ...presupuesto, estado: 'Rechazado' }], HOY).total).toBe(0);
  });
});
