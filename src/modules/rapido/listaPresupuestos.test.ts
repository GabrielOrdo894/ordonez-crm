import { describe, expect, it } from 'vitest';
import type { Cliente } from '../clientes/types';
import type { Linea } from '../finanzas/lineas';
import type { Presupuesto } from '../finanzas/presupuestos/types';
import {
  aligerar,
  clienteDePresupuesto,
  filtrarPresupuestos,
  resumenImportes,
  textoCompartir,
} from './listaPresupuestos';

const linea = (x: Partial<Linea>): Linea => ({
  designacion: 'd',
  referencia: 'R',
  descripcion: '',
  unidad: 'ud',
  tipo_servicio: 'Obra',
  cantidad: 1,
  precio_unit: 100,
  total_sin_iva: 100,
  total_con_iva: 110,
  es_incluido: false,
  ...x,
});

const p = (x: Partial<Presupuesto>): Presupuesto =>
  ({
    id: 'x',
    created_at: '2026-12-01T10:00:00Z',
    numero: 'P-2026-0001',
    visita_id: null,
    titulo: 'Baño',
    cliente_nombre: 'Ana Etxe',
    cliente_dir: 'Calle Mayor 1, Irún',
    cliente_dir_extra: null,
    cliente_tel: '+33 6 87 52 40 12',
    cliente_email: 'Ana@Example.com',
    idioma: 'Español',
    tipo: 'normal',
    tipo_iva: 'TVA_10',
    fecha_emision: '2026-12-01',
    estado: 'Pendiente',
    lineas: [linea({})],
    plan_pago: [],
    ...x,
  }) as Presupuesto;

describe('filtrarPresupuestos', () => {
  const lista = [
    p({ id: 'a', fecha_emision: '2026-11-01' }),
    p({ id: 'b', numero: 'P-2026-0144', estado: 'Borrador', fecha_emision: '2026-12-22' }),
    p({ id: 'c', cliente_nombre: null, cliente_tel: null, titulo: null, cliente_dir: null }),
  ];
  const ids = (q: string, e: Parameters<typeof filtrarPresupuestos>[2] = 'Todos') =>
    filtrarPresupuestos(lista, q, e).map((x) => x.id);

  it('ordena del más reciente al más antiguo e incluye los que no tienen cliente', () => {
    expect(ids('')).toEqual(['b', 'c', 'a']);
  });
  it('filtra por estado', () => expect(ids('', 'Borrador')).toEqual(['b']));
  it('busca por número, nombre sin acentos y calle', () => {
    expect(ids('0144')).toEqual(['b']);
    expect(ids('etxe bano')).toEqual(['b', 'a']);
    expect(ids('p-2026-0144')).toEqual(['b']);
  });
  it('busca por teléfono nacional o con prefijo', () => {
    expect(ids('06 87 52')).toEqual(['b', 'a']);
    expect(ids('+33 6 87 52 40 12')).toEqual(['b', 'a']);
  });
});

describe('clienteDePresupuesto', () => {
  const cliente = {
    id: '687524012',
    telefono: '+33687524012',
    email: 'ana@example.com',
    visitas: [{ id: 'v1' }],
  } as unknown as Cliente;
  it('enlaza por visita, teléfono o email', () => {
    const sin = { visita_id: null, cliente_tel: null, cliente_email: null };
    expect(clienteDePresupuesto({ ...sin, visita_id: 'v1' }, [cliente])).toBe(cliente);
    expect(clienteDePresupuesto({ ...sin, cliente_tel: '06 87 52 40 12' }, [cliente])).toBe(
      cliente,
    );
    expect(clienteDePresupuesto({ ...sin, cliente_email: 'ANA@example.com' }, [cliente])).toBe(
      cliente,
    );
  });
  it('sin datos de contacto devuelve null aunque haya clientes sin teléfono', () => {
    const otro = { id: 'z', telefono: '', email: null, visitas: [] } as unknown as Cliente;
    expect(
      clienteDePresupuesto({ visita_id: null, cliente_tel: null, cliente_email: null }, [otro]),
    ).toBeNull();
  });
});

describe('resumenImportes', () => {
  it('suma sin contar lo incluido', () => {
    expect(resumenImportes(p({ lineas: [linea({}), linea({ es_incluido: true })] }))).toEqual({
      base: 100,
      iva: 10,
      total: 110,
      totalMax: null,
    });
  });
  it('da el máximo en un orientativo con rango', () => {
    const r = resumenImportes(
      p({ tipo: 'orientativo', lineas: [linea({ precio_unit_max: 200 })] }),
    );
    expect(r.totalMax).toBeCloseTo(220);
  });
  it('no rompe con líneas nulas', () => {
    expect(resumenImportes(p({ lineas: null as unknown as Linea[] })).total).toBe(0);
  });
});

describe('textoCompartir y aligerar', () => {
  it('va en el idioma del documento y sin notas internas ni importes', () => {
    const interno = p({ idioma: 'Français', nota_interna: 'SECRETO' });
    const texto = textoCompartir(interno);
    expect(texto).toContain('devis P-2026-0001');
    expect(texto).not.toContain('SECRETO');
    expect(texto).not.toContain('€');
    expect(textoCompartir(p({}))).toContain('su presupuesto P-2026-0001');
  });
  it('quita lo pesado y conserva las partidas', () => {
    const r = aligerar(p({ firma_base64: 'x'.repeat(50), terminos_condiciones: 'largo' }));
    expect(r.firma_base64).toBeNull();
    expect(r.terminos_condiciones).toBeNull();
    expect(r.lineas).toHaveLength(1);
  });
});
