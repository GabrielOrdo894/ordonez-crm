import { describe, expect, it } from 'vitest';
import { aperturaCuadra, construirAsientosApertura } from './aperturaEjercicio';
import { aperturaComoAsientosFec, construirFec, validarFec, type AsientoFec } from './fec';

const e2026 = { inicio: '2026-07-01', fin: '2026-12-31' };
const libro = [
  // Capital
  { fecha: '2026-07-07', cuenta: '467', debe: 1000, haber: 0 },
  { fecha: '2026-07-07', cuenta: '1013', debe: 0, haber: 1000 },
  // Venta cobrada
  { fecha: '2026-09-10', cuenta: '411', debe: 1200, haber: 0 },
  { fecha: '2026-09-10', cuenta: '706', debe: 0, haber: 1000 },
  { fecha: '2026-09-10', cuenta: '44574', debe: 0, haber: 200 },
  { fecha: '2026-09-20', cuenta: '512', debe: 1200, haber: 0 },
  { fecha: '2026-09-20', cuenta: '411', debe: 0, haber: 1200 },
  // Gasto
  { fecha: '2026-10-01', cuenta: '606', debe: 300, haber: 0 },
  { fecha: '2026-10-01', cuenta: '512', debe: 0, haber: 300 },
  // Ejercicio siguiente: no entra
  { fecha: '2027-01-05', cuenta: '512', debe: 50, haber: 0 },
  { fecha: '2027-01-05', cuenta: '706', debe: 0, haber: 50 },
];

describe('construirAsientosApertura', () => {
  it('saldos de balance al cierre y resultado sin afectar en 120 (beneficio)', () => {
    const lineas = construirAsientosApertura(libro, e2026, false);
    expect(lineas).toEqual([
      { cuenta: '1013', debe: 0, haber: 1000 },
      { cuenta: '120', debe: 0, haber: 700 },
      { cuenta: '44574', debe: 0, haber: 200 },
      { cuenta: '467', debe: 1000, haber: 0 },
      { cuenta: '512', debe: 900, haber: 0 },
    ]);
    expect(aperturaCuadra(lineas)).toBe(true);
  });

  it('resultado ya afectado: va al report à nouveau (110), y una pérdida a 129 / 119', () => {
    expect(construirAsientosApertura(libro, e2026, true).find((l) => l.cuenta === '110')).toEqual({
      cuenta: '110',
      debe: 0,
      haber: 700,
    });
    const perdida = [
      { fecha: '2026-10-01', cuenta: '606', debe: 500, haber: 0 },
      { fecha: '2026-10-01', cuenta: '512', debe: 0, haber: 500 },
    ];
    expect(construirAsientosApertura(perdida, e2026, false)).toEqual([
      { cuenta: '129', debe: 500, haber: 0 },
      { cuenta: '512', debe: 0, haber: 500 },
    ]);
    expect(construirAsientosApertura(perdida, e2026, true)[0]).toEqual({
      cuenta: '119',
      debe: 500,
      haber: 0,
    });
  });

  it('el resultado de ejercicios anteriores entra en 110/119 y neto con la dotación a reserva (110 → 106)', () => {
    const e2027 = { inicio: '2027-01-01', fin: '2027-12-31' };
    const conAfectacion = [
      ...libro,
      { fecha: '2027-05-10', cuenta: '110', debe: 35, haber: 0 },
      { fecha: '2027-05-10', cuenta: '106', debe: 0, haber: 35 },
    ];
    const lineas = construirAsientosApertura(conAfectacion, e2027, false);
    expect(lineas.find((l) => l.cuenta === '110')).toEqual({ cuenta: '110', debe: 0, haber: 665 });
    expect(lineas.find((l) => l.cuenta === '106')).toEqual({ cuenta: '106', debe: 0, haber: 35 });
    expect(lineas.find((l) => l.cuenta === '120')).toEqual({ cuenta: '120', debe: 0, haber: 50 });
    expect(aperturaCuadra(lineas)).toBe(true);
  });

  it('sin errores de coma flotante (céntimos)', () => {
    const muchos = Array.from({ length: 10 }, () => [
      { fecha: '2026-09-01', cuenta: '512', debe: 0.1, haber: 0 },
      { fecha: '2026-09-01', cuenta: '706', debe: 0, haber: 0.1 },
    ]).flat();
    expect(construirAsientosApertura(muchos, e2026, false).find((l) => l.cuenta === '512')).toEqual(
      { cuenta: '512', debe: 1, haber: 0 },
    );
  });
});

describe('FEC con asientos de apertura', () => {
  const e2027 = { inicio: '2027-01-01', fin: '2027-12-31' };
  const apertura = construirAsientosApertura(libro, e2026, false).map((l, i) => ({
    ...l,
    id: `an${i}`,
    ejercicio: 2027,
    fecha: '2027-01-01',
    concepto: "A-nouveaux — ouverture de l'exercice 2027",
    created_at: `2027-05-20T10:00:00.00${i}Z`,
  }));
  const venta: AsientoFec[] = [
    {
      id: 'v1',
      fecha: '2027-01-05',
      cuenta: '512',
      debe: 50,
      haber: 0,
      concepto: 'x',
      documento_tipo: 'factura',
      documento_id: 'f9',
      tipo_evento: 'cobro',
      pago_id: 'p9',
      created_at: '2027-01-05T10:00:00Z',
    },
    {
      id: 'v2',
      fecha: '2027-01-05',
      cuenta: '411',
      debe: 0,
      haber: 50,
      concepto: 'x',
      documento_tipo: 'factura',
      documento_id: 'f9',
      tipo_evento: 'cobro',
      pago_id: 'p9',
      created_at: '2027-01-05T10:00:00Z',
    },
  ];
  // La apertura se crea en mayo (después de la venta de enero) pero va la primera.
  const fec = construirFec([...venta, ...aperturaComoAsientosFec(apertura)], e2027, new Map());
  const filas = fec
    .split('\r\n')
    .filter(Boolean)
    .map((l) => l.split('\t'));

  it('va la primera, en el diario AN con un único número de escritura', () => {
    expect(filas[1].slice(0, 4)).toEqual(['AN', 'A-nouveaux', 'AN00001', '20270101']);
    const an = filas.filter((f) => f[0] === 'AN');
    expect(an).toHaveLength(apertura.length);
    expect(new Set(an.map((f) => f[2]))).toEqual(new Set(['AN00001']));
    expect(filas[apertura.length + 1][2]).toBe('BQ00001');
  });

  it('el fichero pasa el validador', () => {
    expect(validarFec(fec, e2027)).toEqual([]);
  });
});
