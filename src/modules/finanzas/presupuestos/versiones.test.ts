import { describe, expect, it } from 'vitest';
import {
  avisoVersion,
  cambiaImportes,
  diffVersiones,
  difiereDeSnapshot,
  esSoloAnadido,
  listarVersiones,
  planSinFechas,
  siguienteEtiqueta,
  snapshotDe,
  type ContextoAviso,
} from './versiones';
import type { Linea } from '../lineas';
import type { VersionPresupuesto } from './types';

const linea = (referencia: string, precio: number, extra: Partial<Linea> = {}): Linea => ({
  designacion: `Partida ${referencia}`,
  referencia,
  descripcion: '',
  unidad: 'forfait',
  tipo_servicio: 'Travaux',
  cantidad: 1,
  precio_unit: precio,
  total_sin_iva: precio,
  total_con_iva: precio * 1.1,
  es_incluido: false,
  ...extra,
});

const base = {
  lineas: [linea('A', 100), linea('B', 200)],
  plan_pago: [
    { concepto: 'Inicio', porcentaje: 50, importe: 165 },
    { concepto: 'Final', porcentaje: 50, importe: 165 },
  ],
  nota: 'Nota',
  titulo: 'Devis',
  tipo_iva: 'TVA_10',
  terminos_condiciones: null,
  condiciones_pago: null,
};

const version = (over: Partial<VersionPresupuesto>): VersionPresupuesto => ({
  id: 'v',
  presupuesto_id: 'p',
  orden: 1,
  etiqueta: 'V1',
  motivo: null,
  autor: null,
  origen: 'crm',
  total_ht: 300,
  total_ttc: 330,
  documenso_envelope_id: null,
  documenso_signing_url: null,
  created_at: '2026-12-01T10:00:00Z',
  ...snapshotDe({ ...base, formato: 'completo', portada_foto_url: null, fecha_emision: '2026-12-01', fecha_validez: '2026-12-16' }),
  ...over,
});

describe('planSinFechas', () => {
  it('quita la fecha prevista de cobro', () => {
    expect(planSinFechas([{ concepto: 'X', porcentaje: 100, importe: 10, fecha_prevista: '2026-12-20' }])).toEqual([
      { concepto: 'X', porcentaje: 100, importe: 10 },
    ]);
    expect(planSinFechas(null)).toEqual([]);
  });
});

describe('difiereDeSnapshot', () => {
  it('no difiere si solo cambia el orden de las claves, la fecha prevista o null/vacío', () => {
    const b = {
      ...base,
      nota: 'Nota',
      terminos_condiciones: '',
      lineas: base.lineas.map((l) => JSON.parse(JSON.stringify(l, Object.keys(l).sort())) as Linea),
      plan_pago: base.plan_pago.map((p) => ({ ...p, fecha_prevista: '2027-01-01' })),
    };
    expect(difiereDeSnapshot(base, b)).toBe(false);
  });
  it('difiere si cambia la nota, el título o las condiciones', () => {
    expect(difiereDeSnapshot(base, { ...base, nota: 'Otra' })).toBe(true);
    expect(difiereDeSnapshot(base, { ...base, titulo: 'Otro' })).toBe(true);
    expect(difiereDeSnapshot(base, { ...base, condiciones_pago: { delaiEs: '7 días' } })).toBe(true);
  });
});

describe('cambiaImportes', () => {
  it('detecta precio, cantidad, líneas, IVA y reparto del plan', () => {
    expect(cambiaImportes(base, { ...base, nota: 'otra' } as typeof base)).toBe(false);
    expect(cambiaImportes(base, { ...base, lineas: [linea('A', 100), linea('B', 250)] })).toBe(true);
    expect(cambiaImportes(base, { ...base, lineas: [linea('A', 100, { cantidad: 2 }), linea('B', 200)] })).toBe(true);
    expect(cambiaImportes(base, { ...base, lineas: [linea('A', 100)] })).toBe(true);
    expect(cambiaImportes(base, { ...base, tipo_iva: 'TVA_20' })).toBe(true);
    expect(
      cambiaImportes(base, {
        ...base,
        plan_pago: [
          { concepto: 'Inicio', porcentaje: 30, importe: 99 },
          { concepto: 'Final', porcentaje: 70, importe: 231 },
        ],
      }),
    ).toBe(true);
  });
  it('un cambio de texto de una línea no cambia importes', () => {
    expect(cambiaImportes(base, { ...base, lineas: [linea('A', 100, { designacion: 'Nuevo' }), linea('B', 200)] })).toBe(false);
  });
});

describe('esSoloAnadido', () => {
  it('true si se conservan las líneas y hay alguna más', () => {
    expect(esSoloAnadido(base, { ...base, lineas: [...base.lineas, linea('C', 50)] })).toBe(true);
  });
  it('false si cambia algún importe o no hay líneas nuevas', () => {
    expect(esSoloAnadido(base, { ...base, lineas: [linea('A', 90), linea('B', 200), linea('C', 50)] })).toBe(false);
    expect(esSoloAnadido(base, base)).toBe(false);
    expect(esSoloAnadido(base, { ...base, tipo_iva: 'TVA_20', lineas: [...base.lineas, linea('C', 1)] })).toBe(false);
  });
});

describe('diffVersiones', () => {
  it('lista cambios, altas y bajas por referencia', () => {
    const cambios = diffVersiones(
      { lineas: [linea('A', 100), linea('B', 200), linea('NET', 0, { es_incluido: true })] },
      { lineas: [linea('A', 120), linea('C', 50), linea('NET', 0, { es_incluido: true })] },
    );
    expect(cambios).toEqual([
      { ref: 'A', partida: 'Partida A', antes: '100,00 €', ahora: '120,00 €' },
      { ref: 'C', partida: 'Partida C', antes: '—', ahora: '50,00 €' },
      { ref: 'B', partida: 'Partida B', antes: '200,00 €', ahora: '—' },
    ]);
  });
});

describe('siguienteEtiqueta', () => {
  it('propone la siguiente entera o el ajuste menor', () => {
    expect(siguienteEtiqueta([])).toBe('V1');
    expect(siguienteEtiqueta(['V1', 'V2', 'V2.1'])).toBe('V3');
    expect(siguienteEtiqueta(['V1', 'V2', 'V2.1'], true)).toBe('V2.2');
    expect(siguienteEtiqueta(['V1', 'V2'], true)).toBe('V2.1');
    expect(siguienteEtiqueta(['V9', 'V10'])).toBe('V11');
  });
});

describe('listarVersiones', () => {
  it('mezcla versiones guardadas y resúmenes antiguos y marca los chips', () => {
    const v1 = version({ id: 'v1', orden: 1, etiqueta: 'V1', origen: 'reconstruida', fecha_emision: '2026-11-21' });
    const v2 = version({ id: 'v2', orden: 2, etiqueta: 'V2', fecha_emision: '2026-12-12' });
    const v3 = version({ id: 'v3', orden: 3, etiqueta: 'V3', fecha_emision: '2026-12-12' });
    const items = listarVersiones(
      { estado: 'Aceptado', version_id: 'v2', version_aceptada_id: 'v2' },
      [v3, v2, v1],
      [
        { id: 'r0', tipo: 'version', fecha: '2026-10-28', titulo: 'V0', created_at: '', datos: { version: 0.5, total_ttc: 1 } },
        { id: 'r1', tipo: 'version', fecha: '2026-11-21', titulo: 'x', created_at: '', datos: { version: 1, total_ttc: 1, version_id: 'v1' } },
      ],
    );
    expect(items.map((i) => i.etiqueta)).toEqual(['V0.5', 'V1', 'V2', 'V3']);
    expect(items[0].chips).toEqual(['solo_resumen']);
    expect(items[1].chips).toEqual(['reconstruida']);
    expect(items[2].chips).toEqual(['en_curso', 'aceptada']);
    expect(items[3].chips).toEqual(['propuesta']);
  });
});

describe('avisoVersion', () => {
  const presupuesto: ContextoAviso['presupuesto'] = {
    estado: 'Aceptado',
    firmado: true,
    firma_fecha: '2026-12-11T16:00:00Z',
    firma_metodo: 'documenso',
    version_id: 'v2',
    version_aceptada_id: 'v2',
  };
  const versiones = [
    { id: 'v1', etiqueta: 'V1', total_ttc: 1000, orden: 1 },
    { id: 'v2', etiqueta: 'V2', total_ttc: 5210.7, orden: 2 },
  ];

  it('bloquea si hay factura final', () => {
    const a = avisoVersion({
      presupuesto,
      versiones,
      facturas: [{ tipo: 'normal', numero: 'F-2026-0001' }],
      accion: 'editar_propuesta',
    });
    expect(a).toHaveLength(1);
    expect(a[0].nivel).toBe('bloqueo');
    expect(a[0].texto).toContain('F-2026-0001');
  });

  it('avisa de que la propuesta no toca lo aceptado y menciona los acomptes', () => {
    const a = avisoVersion({
      presupuesto,
      versiones,
      facturas: [{ tipo: 'acompte', numero: 'AC-2026-0024' }],
      accion: 'editar_propuesta',
      etiquetaPropuesta: 'V3',
      fechaAceptacion: '2026-12-11',
    });
    expect(a[0].nivel).toBe('aviso');
    expect(a[0].texto).toContain('Esta no es la versión con la que se está trabajando');
    expect(a[0].texto).toContain('aceptó la V2 (5 210,70 € TTC)');
    expect(a[0].texto).toContain('firmada por Documenso');
    expect(a[0].texto).toContain('se guarda en la V3 como propuesta');
    expect(a[0].texto).toContain('AC-2026-0024');
  });

  it('en la versión vigente aceptada, un cambio de importes avisa y sugiere avenant si solo añade', () => {
    const a = avisoVersion({
      presupuesto: { ...presupuesto, firmado: false, firma_metodo: 'manual' },
      versiones,
      facturas: [],
      accion: 'editar_vigente',
      cambiaImportes: true,
      soloAnadido: true,
      etiquetaPropuesta: 'V3',
    });
    expect(a.map((x) => x.nivel)).toEqual(['aviso', 'sugerencia']);
    expect(a[0].texto).not.toContain('Documenso');
  });

  it('sin cambios de importes en la vigente no avisa', () => {
    expect(avisoVersion({ presupuesto, versiones, facturas: [], accion: 'editar_vigente', cambiaImportes: false })).toEqual([]);
  });

  it('restaurar: bloquea si está aceptado e informa si no', () => {
    expect(avisoVersion({ presupuesto, versiones, facturas: [], accion: 'restaurar' })[0].nivel).toBe('bloqueo');
    const a = avisoVersion({
      presupuesto: { ...presupuesto, estado: 'Pendiente', firmado: false },
      versiones,
      facturas: [],
      accion: 'restaurar',
      version: { etiqueta: 'V1' },
      hayCambiosSinVersion: true,
    });
    expect(a[0].nivel).toBe('info');
    expect(a[0].texto).toContain('La V1 pasa a ser la versión en curso');
    expect(a[0].texto).toContain('se guardan antes');
  });
});
