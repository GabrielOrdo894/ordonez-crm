import { GRUPOS_CATEGORIA } from '../finanzas/gastos/categorias';
import { porcentajeIva, euroEntero, esServicioSegunCuenta } from '../finanzas/iva';

// Cálculo de la CA3 de un mes (TVA sur encaissements), sacado tal cual de AsistenteIvaPage.tsx
// (2026-12-14, rediseño de Fiscalidad) para que el asistente en 3 pasos, la cabecera de la pestaña TVA
// y los KPI de Inicio usen exactamente las mismas cifras. No cambia ninguna regla de cálculo.

export type FacturaFr = {
  id: string;
  numero: string | null;
  cliente_nombre: string | null;
  fecha_factura: string | null;
  tipo_iva: string | null;
  lineas: { es_incluido: boolean; total_sin_iva: number }[];
  fraccion_tva_exigible: number | null;
};

// Un pago real (pagos_factura) de una factura de Francia normal/acompte, con el tipo_iva de su
// factura embebido vía el join — base de la TVA collectée desde 2026-09-08 (ver comentario grande
// más abajo, en la query de `pagos`).
export type PagoFr = {
  fecha: string;
  monto: number;
  facturas: { id: string; numero: string | null; cliente_nombre: string | null; tipo_iva: string | null };
};

export type GastoFr = {
  id: string;
  descripcion: string | null;
  proveedor: string | null;
  num_factura_proveedor: string | null;
  fecha: string | null;
  tipo_iva: string | null;
  cuenta_contable: string | null;
  importe_base: number | null;
  importe_iva: number | null;
};

// Derivadas de TIPOS_IVA (iva.ts) en vez de literales propios — asientosContables.ts usa la misma
// fuente para la autoliquidación intracom/importación, así que una tasa nueva solo se cambia en un
// sitio (antes eran dos `0.2` independientes con riesgo real de divergir, corregido 2026-09-08).
const TASA_ESTANDAR = porcentajeIva('TVA_20') / 100;
const TASA_REDUCIDA_10 = porcentajeIva('TVA_10') / 100;
const CUENTAS_IMMOBILISATIONS = GRUPOS_CATEGORIA.find((g) => g.id === 'immobilisations')?.cuentas ?? [];

// Base de una rectificativa que regulariza TVA ya declarada: solo la parte que anula lo que la
// factura original ya había cobrado (fraccion_tva_exigible). La parte de lo no cobrado nunca se
// declaró (TVA sur encaissements) y deducirla declaraba TVA de menos (auditoría 2026-10-01).
function baseFactura(f: FacturaFr) {
  return f.lineas.reduce((s, l) => s + (l.es_incluido ? 0 : l.total_sin_iva), 0) * (f.fraccion_tva_exigible ?? 1);
}

// Base sin IVA de un pago concreto (cash-basis) — todas las líneas de una factura comparten el
// mismo tipo_iva, así que la proporción base/total es uniforme y se puede aplicar directamente al
// importe cobrado (parcial o no) sin volver a leer `lineas`.
export function baseSinIvaDePago(p: PagoFr) {
  const pct = porcentajeIva(p.facturas.tipo_iva);
  return pct > 0 ? p.monto / (1 + pct / 100) : p.monto;
}

// Un documento que suma en una línea de la declaración — se muestra al desplegar la línea para
// saber de dónde sale cada importe (petición de Gabriel 2026-09-29). La suma de los detalles de una
// línea es exactamente su total.
export type Detalle = { clave: string; fecha: string | null; documento: string; tercero: string; base?: number; taxe?: number; facturaId?: string; gastoId?: string };
export type Fila = { linea: string; label: string; base?: number; taxe?: number; nota?: string; detalle?: Detalle[] };

function detallePago(p: PagoFr, tasa?: number): Detalle {
  const base = baseSinIvaDePago(p);
  return {
    clave: `pago-${p.facturas.id}-${p.fecha}-${p.monto}`,
    fecha: p.fecha,
    documento: `Cobro ${p.facturas.numero ?? ''}`.trim(),
    tercero: p.facturas.cliente_nombre ?? '—',
    base,
    taxe: tasa != null ? base * tasa : undefined,
    facturaId: p.facturas.id,
  };
}

function detalleRectificativa(f: FacturaFr, tasa?: number): Detalle {
  const base = baseFactura(f);
  return {
    clave: `rect-${f.id}`,
    fecha: f.fecha_factura,
    documento: `Rectificativa ${f.numero ?? ''}`.trim(),
    tercero: f.cliente_nombre ?? '—',
    base,
    taxe: tasa != null ? base * tasa : undefined,
    facturaId: f.id,
  };
}

// `taxe`: 'iva' = IVA deducible del propio gasto; número = autoliquidación (base × tasa).
function detalleGasto(g: GastoFr, taxe?: 'iva' | number): Detalle {
  const base = g.importe_base ?? 0;
  return {
    clave: `gasto-${g.id}`,
    fecha: g.fecha,
    documento: g.num_factura_proveedor ? `Factura ${g.num_factura_proveedor}` : (g.descripcion ?? 'Gasto'),
    tercero: g.proveedor ?? g.descripcion ?? '—',
    base,
    taxe: taxe === 'iva' ? (g.importe_iva ?? 0) : taxe != null ? base * taxe : undefined,
    gastoId: g.id,
  };
}

export type EntradaCa3 = {
  pagos: PagoFr[] | undefined;
  rectificativas: FacturaFr[] | undefined;
  gastos: GastoFr[] | undefined;
  creditoAnterior: number;
};

export function calcularCa3({ pagos, rectificativas, gastos, creditoAnterior }: EntradaCa3) {
  const ps = pagos ?? [];
  const rs = rectificativas ?? [];
  const gs = gastos ?? [];

  const pagos20 = ps.filter((p) => p.facturas.tipo_iva === 'TVA_20');
  const pagos10 = ps.filter((p) => p.facturas.tipo_iva === 'TVA_10');
  const pagosExentos = ps.filter((p) => p.facturas.tipo_iva === 'EXENTO');
  const rect20 = rs.filter((f) => f.tipo_iva === 'TVA_20');
  const rect10 = rs.filter((f) => f.tipo_iva === 'TVA_10');
  const rectExentas = rs.filter((f) => f.tipo_iva === 'EXENTO');
  // Compras a proveedores de otro Estado miembro: los BIENES van en B2 (y su TVA en la línea 17); los
  // SERVICIOS van en A3 y no entran en la 17 (notice 3310-CA3 2026, contrastado 2026-10-09). Antes
  // todo caía en B2. La TVA autoliquidada y su deducción son las mismas en los dos casos.
  const gastosAutoliquidadosUE = gs.filter((g) => g.tipo_iva === 'INTRACOM');
  const gastosIntracom = gastosAutoliquidadosUE.filter((g) => !esServicioSegunCuenta(g.cuenta_contable));
  const gastosServiciosUE = gastosAutoliquidadosUE.filter((g) => esServicioSegunCuenta(g.cuenta_contable));
  // Importación fuera de la UE — desde 2022 se autoliquida en la CA3 igual que una adquisición
  // intracomunitaria, pero en casillas propias y distintas (A4/24, no B2/17 — confirmado por
  // investigación real, auditoría 2026-08-21): la base va en A4 (no en B2) y la TVA autoliquidada
  // se declara/deduce en la casilla 24 (no en la 17), aunque el mecanismo de cálculo interno sea
  // el mismo simple×20% que ya se usaba para intracomunitario.
  const gastosImportacion = gs.filter((g) => g.tipo_iva === 'IMPORTACION');

  const baseB2 = gastosIntracom.reduce((s, g) => s + (g.importe_base ?? 0), 0);
  const baseA4 = gastosImportacion.reduce((s, g) => s + (g.importe_base ?? 0), 0);
  const baseA3 = gastosServiciosUE.reduce((s, g) => s + (g.importe_base ?? 0), 0);
  const baseE2 = Math.max(
    0,
    pagosExentos.reduce((s, p) => s + baseSinIvaDePago(p), 0) + rectExentas.reduce((s, f) => s + baseFactura(f), 0),
  );

  // Base gravable = cobros del mes (cash-basis, ver comentario en la query de `pagos` arriba).
  const baseVentas20 = pagos20.reduce((s, p) => s + baseSinIvaDePago(p), 0);
  const baseVentas10 = pagos10.reduce((s, p) => s + baseSinIvaDePago(p), 0);

  // Rectificativas (notas de crédito): la CA3 no admite importes negativos — la base va en B5
  // (régularisations) y la TVA a recuperar en la línea 21 ("dont régularisation sur TVA
  // collectée"), en positivo.
  const rectGravadas = [...rect20, ...rect10];
  const baseB5 = Math.abs(rectGravadas.reduce((s, f) => s + baseFactura(f), 0));
  const iva21 =
    Math.abs(rect20.reduce((s, f) => s + baseFactura(f), 0)) * TASA_ESTANDAR +
    Math.abs(rect10.reduce((s, f) => s + baseFactura(f), 0)) * TASA_REDUCIDA_10;

  // OJO revisado 2026-08-11 (y de nuevo 2026-08-21 al añadir importación): iva19 no excluye
  // tipo_iva === 'INTRACOM'/'IMPORTACION' a propósito — no hace falta. GastoForm.tsx fuerza
  // `porcentaje = 0` (y por tanto importe_iva = 0) para cualquier gasto marcado como
  // intracomunitario o importación, así que ninguno de los dos aporta nada aquí — su IVA solo
  // entra por taxe17/taxe24 (autoliquidación), sin duplicarse. Si algún día se permite editar
  // importe_iva a mano en esos casos, esto habría que revisarlo.
  const gastosImmo = gs.filter((g) => g.cuenta_contable && CUENTAS_IMMOBILISATIONS.includes(g.cuenta_contable));
  const iva19 = gastosImmo.reduce((s, g) => s + (g.importe_iva ?? 0), 0);
  const gastosOtros = gs.filter(
    (g) =>
      g.tipo_iva !== 'INTRACOM' &&
      g.tipo_iva !== 'IMPORTACION' &&
      (!g.cuenta_contable || !CUENTAS_IMMOBILISATIONS.includes(g.cuenta_contable)),
  );
  const iva20Gastos = gastosOtros.reduce((s, g) => s + (g.importe_iva ?? 0), 0);

  const detalle08 = [
    ...pagos20.map((p) => detallePago(p, TASA_ESTANDAR)),
    ...gastosIntracom.map((g) => detalleGasto(g, TASA_ESTANDAR)),
    ...gastosServiciosUE.map((g) => detalleGasto(g, TASA_ESTANDAR)),
  ];
  const detalle9B = pagos10.map((p) => detallePago(p, TASA_REDUCIDA_10));
  const positivo = (d: Detalle): Detalle => ({
    ...d,
    base: d.base != null ? Math.abs(d.base) : undefined,
    taxe: d.taxe != null ? Math.abs(d.taxe) : undefined,
  });
  const detalleRect = [
    ...rect20.map((f) => positivo(detalleRectificativa(f, TASA_ESTANDAR))),
    ...rect10.map((f) => positivo(detalleRectificativa(f, TASA_REDUCIDA_10))),
  ];
  const conIva = (g: GastoFr) => (g.importe_iva ?? 0) !== 0;

  // Importes de la declaración, en euros enteros como los pide el formulario. Cada base se
  // redondea por separado y los totales (A1, 08, 16, 23, 25, 28) son la suma de líneas ya
  // redondeadas, igual que los calcula el formulario: así lo que se copia cuadra con lo que él
  // suma. La taxe de las líneas con tipo (08, 9B) y de las autoliquidaciones (17, 24) sale de su
  // base ya redondeada × tipo. El desglose de cada línea conserva los céntimos de cada documento.
  const eVentas20 = euroEntero(baseVentas20);
  const eVentas10 = euroEntero(baseVentas10);
  const eB2 = euroEntero(baseB2);
  const eA4 = euroEntero(baseA4);
  const eA3 = euroEntero(baseA3);
  const eTaxe17 = euroEntero(eB2 * TASA_ESTANDAR);
  const eTaxe24 = euroEntero(eA4 * TASA_ESTANDAR);
  // La TVA autoliquidada de B2 (intracom) y A4 (importaciones) va DENTRO de la línea 08 (tipo del
  // 20 %) — la 17 y la 24 son solo "dont". Antes la 08 salía sin ella y, copiada al formulario
  // oficial, se declaraban 1.443 € de menos en septiembre (auditoría TVA 2026-09-29, notice
  // 3310-CA3).
  // Las importaciones tienen sus propias líneas de TVA brute (I1 a I6, I1 = 20 %): no van en la 08
  // (formulario y notice «TVA à l'importation», contrastado 2026-10-09). La aduana las prerrellena.
  const eBase08 = eVentas20 + eB2 + eA3;
  const eTaxe08 = euroEntero(eBase08 * TASA_ESTANDAR);
  const eTaxeA3 = euroEntero(eA3 * TASA_ESTANDAR);
  const eTaxe9B = euroEntero(eVentas10 * TASA_REDUCIDA_10);
  const eTaxe16 = eTaxe08 + eTaxe9B + eTaxe24;
  const eIva19 = euroEntero(iva19);
  const eIva20 = euroEntero(iva20Gastos) + eTaxe17 + eTaxeA3 + eTaxe24;
  const eIva21 = euroEntero(iva21);
  const eIva22 = euroEntero(creditoAnterior);
  const eIva23 = eIva19 + eIva20 + eIva21 + eIva22;
  const eIva25 = eIva23 > eTaxe16 ? eIva23 - eTaxe16 : 0;
  const eIva28 = eTaxe16 > eIva23 ? eTaxe16 - eIva23 : 0;

  return {
    seccionA_taxadas: [
      {
        linea: 'A1',
        label: 'Ventes, prestations de services',
        base: eVentas20 + eVentas10,
        detalle: [...pagos20.map((p) => detallePago(p)), ...pagos10.map((p) => detallePago(p))],
      },
      {
        linea: 'A3',
        label: "Achats de prestations de services auprès d'un assujetti non établi en France",
        base: eA3,
        detalle: gastosServiciosUE.map((g) => detalleGasto(g)),
      },
      { linea: 'B2', label: 'Acquisitions intracommunautaires (biens)', base: eB2, detalle: gastosIntracom.map((g) => detalleGasto(g)) },
      { linea: 'A4', label: 'Importations (autoliquidation, hors UE)', base: eA4, detalle: gastosImportacion.map((g) => detalleGasto(g)) },
      { linea: 'B5', label: 'Régularisations (factures rectificatives)', base: euroEntero(baseB5), detalle: detalleRect.map((d) => ({ ...d, taxe: undefined })) },
    ] as Fila[],
    seccionA_noTaxadas: [
      { linea: 'E1', label: 'Exportations hors UE', base: 0 },
      {
        linea: 'E2',
        label: 'Autres opérations non imposables',
        base: euroEntero(baseE2),
        detalle: [...pagosExentos.map((p) => detallePago(p)), ...rectExentas.map((f) => detalleRectificativa(f))],
      },
      { linea: 'F2', label: 'Livraisons intracommunautaires (Ventes B to B)', base: 0 },
    ] as Fila[],
    tvaBruteFrance: [
      { linea: '08', label: 'Taux normal 20 %', base: eBase08, taxe: eTaxe08, detalle: detalle08 },
      { linea: '09', label: 'Taux réduit 5,5 %', base: 0, taxe: 0 },
      { linea: '9B', label: 'Taux réduit 10 %', base: eVentas10, taxe: eTaxe9B, detalle: detalle9B },
      {
        linea: 'I1',
        label: 'Importations — taux normal 20 %',
        base: eA4,
        taxe: eTaxe24,
        detalle: gastosImportacion.map((g) => detalleGasto(g, TASA_ESTANDAR)),
      },
    ] as Fila[],
    tvaBruteDom: [
      { linea: '10', label: 'Taux normal 8,5 % (DOM)', base: 0, taxe: 0 },
      { linea: '11', label: 'Taux réduit 2,1 % (DOM)', base: 0, taxe: 0 },
    ] as Fila[],
    recapitulatif: [
      { linea: '15', label: 'TVA antérieurement déduite à reverser', taxe: 0 },
      { linea: '16', label: 'Total de la TVA brute due (lignes 08 à 5B)', taxe: eTaxe16 },
      {
        linea: '17',
        label: 'Dont TVA sur acquisitions intracommunautaires',
        taxe: eTaxe17,
        detalle: gastosIntracom.map((g) => detalleGasto(g, TASA_ESTANDAR)),
      },
    ] as Fila[],
    tvaDeductible: [
      {
        linea: '19',
        label: 'Biens constituant des immobilisations',
        taxe: eIva19,
        detalle: gastosImmo.filter(conIva).map((g) => detalleGasto(g, 'iva')),
      },
      {
        linea: '20',
        label: 'Autres biens et services',
        taxe: eIva20,
        detalle: [
          ...gastosOtros.filter(conIva).map((g) => detalleGasto(g, 'iva')),
          ...gastosIntracom.map((g) => detalleGasto(g, TASA_ESTANDAR)),
          ...gastosServiciosUE.map((g) => detalleGasto(g, TASA_ESTANDAR)),
          ...gastosImportacion.map((g) => detalleGasto(g, TASA_ESTANDAR)),
        ],
      },
      {
        linea: '24',
        label: 'Dont TVA déductible sur importations',
        taxe: eTaxe24,
        detalle: gastosImportacion.map((g) => detalleGasto(g, TASA_ESTANDAR)),
      },
      { linea: '21', label: 'Autre TVA à déduire (dont régularisation sur TVA collectée)', taxe: eIva21, detalle: detalleRect },
      { linea: '22', label: 'Report du crédit de la précédente déclaration', taxe: eIva22 },
      { linea: '23', label: 'Total TVA déductible (lignes 19 à 2C)', taxe: eIva23 },
    ] as Fila[],
    credito: [
      { linea: '25', label: 'Crédit de TVA (ligne 23 − ligne 16)', taxe: eIva25 },
      { linea: '26', label: 'Remboursement de crédit demandé (formulaire N°3519)', taxe: 0 },
      { linea: '27', label: 'Crédit à reporter (ligne 25 − ligne 26)', taxe: eIva25 },
    ] as Fila[],
    pagar: [
      { linea: '28', label: 'TVA nette due (ligne 16 − ligne 23)', taxe: eIva28 },
      { linea: '32', label: 'Total à payer (ligne 28)', taxe: eIva28 },
    ] as Fila[],
  };
}

export type DatosCa3 = ReturnType<typeof calcularCa3>;

// Todas las líneas en el orden del formulario (exportación CSV, copia al declarar y «Copiar todo»).
export function filasCa3(datos: DatosCa3): Fila[] {
  return [
    ...datos.seccionA_taxadas,
    ...datos.seccionA_noTaxadas,
    ...datos.tvaBruteFrance,
    ...datos.tvaBruteDom,
    ...datos.recapitulatif,
    ...datos.tvaDeductible,
    ...datos.credito,
    ...datos.pagar,
  ];
}

// «Copiar todo» del paso Declarar: una línea por casilla con importe, separada por tabuladores.
export function textoCopiarTodo(filas: Fila[]) {
  return filas
    .filter((f) => (f.base ?? 0) !== 0 || (f.taxe ?? 0) !== 0)
    .map((f) => {
      if (f.base != null && f.taxe != null) return `${f.linea}\tbase ${f.base}\tTVA ${f.taxe}`;
      return `${f.linea}\t${f.base ?? f.taxe ?? 0}`;
    })
    .join('\n');
}
