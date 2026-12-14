import { describe, expect, it } from 'vitest';
import { calcularTNS, fechaLimiteCa3, generarEcheances, remuneracionNetaParaCoste, type ConfigFn } from './calculos';
import {
  gastosCasa,
  maximoSueldoSinPerdidas,
  mesesConSueldo,
  pagosTvaRegistradosComoGasto,
  planSueldo,
  repartoCienEuros,
  urssafDeSueldoMensual,
} from './resumenFiscal';

const config: ConfigFn = (_clave, porDefecto) => porDefecto;
const EJERCICIO_2026 = { inicio: '2026-07-01', fin: '2026-12-31' };

describe('fechaLimiteCa3', () => {
  it('día 21 del mes siguiente, también en diciembre', () => {
    expect(fechaLimiteCa3(2026, 11, 21)).toBe('2026-12-21');
    expect(fechaLimiteCa3(2026, 12, 21)).toBe('2027-01-21');
  });
  it('el calendario fiscal usa la misma fecha', () => {
    const ca3Nov = generarEcheances(2026, config).find((e) => e.titulo === 'CA3 — TVA de Noviembre 2026');
    expect(ca3Nov?.fecha_limite).toBe(fechaLimiteCa3(2026, 11, 21));
  });
});

describe('mesesConSueldo / planSueldo', () => {
  it('el sueldo empieza en septiembre de 2026 (remuneracion_desde)', () => {
    expect(mesesConSueldo(EJERCICIO_2026, '2026-09-01')).toEqual(['2026-09', '2026-10', '2026-11', '2026-12']);
    expect(mesesConSueldo(EJERCICIO_2026, null)).toHaveLength(6);
  });
  it('lo registrado en el 641 cubre los primeros meses; el resto va con el sueldo elegido', () => {
    const plan = planSueldo(['2026-09', '2026-10', '2026-11', '2026-12'], 4000, 2000, 1500);
    expect(plan.map((m) => [m.etiqueta, m.neto, m.pagado])).toEqual([
      ['Septiembre', 2000, true],
      ['Octubre', 2000, true],
      ['Noviembre', 1500, false],
      ['Diciembre', 1500, false],
    ]);
  });
});

describe('urssafDeSueldoMensual', () => {
  it('es calcularTNS de 12 meses repartido por mes y por concepto', () => {
    const r = urssafDeSueldoMensual(2000, config);
    const tns = calcularTNS(24000, config);
    expect(r.mensual).toBeCloseTo(tns.total / 12, 6);
    expect(r.conceptos.reduce((s, c) => s + c.mensual, 0)).toBeCloseTo(tns.total / 12, 0);
    expect(r.costeMensual).toBeCloseTo(2000 + tns.total / 12, 6);
    expect(r.conceptos[0].mensual).toBeGreaterThanOrEqual(r.conceptos[r.conceptos.length - 1].mensual);
  });
  it('sin sueldo no hay URSSAF', () => {
    expect(urssafDeSueldoMensual(0, config).mensual).toBe(0);
  });
});

describe('repartoCienEuros', () => {
  it('lo que pasa de 100 € es lo que falta', () => {
    const r = repartoCienEuros(1000, [
      { clave: 'g', etiqueta: 'Gastos', importe: 900 },
      { clave: 's', etiqueta: 'Sueldo', importe: 200 },
    ]);
    expect(r.partes.map((p) => p.porCien)).toEqual([90, 20]);
    expect(r.falta).toBeCloseTo(10);
    expect(r.sobra).toBe(0);
  });
});

describe('gastosCasa', () => {
  const base = { locauxMes: 42.99, telefonoMes: 22.5, m2Empresa: 5, m2Casa: 120, taxeAnual: 1200, luzMes: 90, internetMes: 35, pctInternet: 50 };
  it('importe fijo de gerant_config', () => {
    expect(gastosCasa({ ...base, metodo: 'fija' }, 4).total).toBeCloseTo((42.99 + 22.5) * 4, 6);
  });
  it('coste real repartido por m² y por uso', () => {
    const r = gastosCasa({ ...base, metodo: 'm2' }, 4);
    expect(r.mensual).toBeCloseTo(100 / 24 + 90 / 24 + 17.5 + 22.5, 6);
  });
});

describe('maximoSueldoSinPerdidas', () => {
  it('neto máximo = remuneracionNetaParaCoste, menos lo pagado, entre los meses que faltan', () => {
    const r = maximoSueldoSinPerdidas(12000, 4000, 2, config);
    expect(r.netoMaxAnual).toBe(remuneracionNetaParaCoste(12000, config));
    expect(r.porMes).toBeCloseTo((r.netoMaxAnual - 4000) / 2, 6);
  });
});

describe('pagosTvaRegistradosComoGasto', () => {
  const declaraciones = [
    { mes: '2026-09', declarado: true, datos: [{ linea: '32', taxe: 1218 }] },
    { mes: '2026-10', declarado: true, datos: [{ linea: '32', taxe: 380 }] },
  ];
  it('detecta el pago de la CA3 de octubre registrado como gasto 6351 (caso real 02/12/2026)', () => {
    const r = pagosTvaRegistradosComoGasto(
      [{ id: 'x', fecha: '2026-12-02', descripcion: 'impot octobre', proveedor: 'DIRECTION GENERALE DES FINANCES PUBLIQUES (DGFIP)', cuenta_contable: '6351', importe_base: 316.67, importe_iva: 63.33 }],
      declaraciones,
    );
    expect(r).toHaveLength(1);
    expect(r[0].mesDeclarado).toBe('2026-10');
    expect(r[0].importe).toBe(380);
  });
  it('no confunde la CFE ni un gasto que no coincide con ninguna CA3', () => {
    const r = pagosTvaRegistradosComoGasto(
      [
        { id: 'a', fecha: '2026-12-15', descripcion: 'CFE 2026', proveedor: 'DGFIP', cuenta_contable: '6351', importe_base: 380, importe_iva: 0 },
        { id: 'b', fecha: '2026-12-15', descripcion: 'impot', proveedor: 'DGFIP', cuenta_contable: '6351', importe_base: 150, importe_iva: 0 },
        { id: 'c', fecha: '2026-12-15', descripcion: 'material', proveedor: 'Leroy', cuenta_contable: '601', importe_base: 380, importe_iva: 0 },
      ],
      declaraciones,
    );
    expect(r).toHaveLength(0);
  });
});
