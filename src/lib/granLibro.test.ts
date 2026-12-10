import { describe, expect, it } from 'vitest';
import { construirGranLibro } from './granLibro';
import type { AsientoFec } from './fec';

const a = (
  id: string,
  fecha: string,
  cuenta: string,
  debe: number,
  haber: number,
  doc: string,
  creado: string,
): AsientoFec => ({
  id,
  fecha,
  cuenta,
  debe,
  haber,
  concepto: doc,
  documento_tipo: 'operacion',
  documento_id: doc,
  tipo_evento: 'creacion',
  pago_id: null,
  created_at: creado,
});

describe('construirGranLibro', () => {
  const libro = [
    a('1', '2026-09-01', '512', 100, 0, 'd1', '2026-09-01T10:00:00Z'),
    a('2', '2026-09-01', '706', 0, 100, 'd1', '2026-09-01T10:00:00Z'),
    a('3', '2027-02-01', '512', 0, 30, 'd2', '2027-02-01T10:00:00Z'),
    a('4', '2027-02-01', '606', 30, 0, 'd2', '2027-02-01T10:00:00Z'),
  ];
  const g = construirGranLibro(libro, { inicio: '2027-01-01', fin: '2027-12-31' });

  it('report à nouveau del balance y del resultado anterior (110); cuentas de gestión desde 0', () => {
    expect(g.map((c) => [c.cuenta, c.aNouveau])).toEqual([
      ['110', -100],
      ['512', 100],
      ['606', 0],
    ]);
  });

  it('saldo acumulado línea a línea con diario y nº de escritura del FEC', () => {
    const banco = g.find((c) => c.cuenta === '512')!;
    expect(banco.movimientos).toEqual([
      {
        fecha: '2027-02-01',
        diario: 'OD',
        numero: 'OD00001',
        concepto: 'd2',
        debe: 0,
        haber: 30,
        saldo: 70,
      },
    ]);
    expect(banco.saldoFinal).toBe(70);
    expect(banco.totalHaber).toBe(30);
  });
});
