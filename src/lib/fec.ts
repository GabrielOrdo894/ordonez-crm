import { etiquetaCuenta } from './asientosContables';

// Fichier des Écritures Comptables (FEC, art. L47 A-I y A47 A-1 del LPF): obligatorio si la
// contabilidad se lleva con un programa — lo es desde que el CRM es la contabilidad oficial de la
// EURL (confirmado por Gabriel, auditoría contable 2026-09-29). 18 columnas separadas por
// tabulador, fechas AAAAMMJJ, importes con coma decimal, codificación ISO 8859-15.

export type AsientoFec = {
  id: string;
  fecha: string;
  cuenta: string;
  debe: number;
  haber: number;
  concepto: string;
  documento_tipo: string;
  documento_id: string;
  tipo_evento: string;
  pago_id: string | null;
  created_at: string;
};

const CABECERA = [
  'JournalCode',
  'JournalLib',
  'EcritureNum',
  'EcritureDate',
  'CompteNum',
  'CompteLib',
  'CompAuxNum',
  'CompAuxLib',
  'PieceRef',
  'PieceDate',
  'EcritureLib',
  'Debit',
  'Credit',
  'EcritureLet',
  'DateLet',
  'ValidDate',
  'Montantdevise',
  'Idevise',
];

// Diario de cada apunte: à-nouveaux (apertura), ventas (emisión de facturas), banco (cobros), compras
// (gastos) y operaciones diversas (bajas de inmovilizado, kilometraje contra la cuenta del asociado...).
export function diario(a: Pick<AsientoFec, 'documento_tipo' | 'tipo_evento'>): { codigo: string; nombre: string } {
  if (a.documento_tipo === 'apertura') return { codigo: 'AN', nombre: 'A-nouveaux' };
  if (a.documento_tipo === 'factura') {
    return a.tipo_evento === 'cobro' ? { codigo: 'BQ', nombre: 'Banque' } : { codigo: 'VE', nombre: 'Ventes' };
  }
  if (a.documento_tipo === 'gasto') return { codigo: 'AC', nombre: 'Achats' };
  return { codigo: 'OD', nombre: 'Opérations diverses' };
}

function fechaFec(iso: string): string {
  return iso.slice(0, 10).replace(/-/g, '');
}

function importeFec(n: number): string {
  return n.toFixed(2).replace('.', ',');
}

// El FEC no admite tabuladores ni saltos de línea dentro de un campo.
function limpio(texto: string): string {
  return texto.replace(/[\t\r\n]+/g, ' ').trim();
}

// Fecha (AAAAMMJJ) de un instante en hora de París — ValidDate es la fecha de validación de la
// escritura en la contabilidad, no la fecha UTC del servidor.
function fechaParisFec(instante: string): string {
  const partes = new Intl.DateTimeFormat('fr-CA', { timeZone: 'Europe/Paris', year: 'numeric', month: '2-digit', day: '2-digit' })
    .format(new Date(instante));
  return partes.replace(/-/g, '');
}

// Cada escritura (EcritureNum) es un lote insertado a la vez para un documento, una fecha y un
// pago — siempre cuadrado. Numeración correlativa por diario dentro del ejercicio en ORDEN DE
// VALIDACIÓN (created_at), como pide el art. A47 A-1 LPF: así es irreversible — una escritura nueva
// siempre recibe el número siguiente, aunque lleve una fecha anterior. Antes se numeraba por
// EcritureDate y una corrección con fecha atrasada renumeraba todas las posteriores entre una
// exportación y otra (auditoría 2026-10-01).
export type EscrituraFec = { codigo: string; nombre: string; numero: string; asientos: AsientoFec[] };

// Agrupa los apuntes del ejercicio en escrituras y las numera (una serie por diario). La usan el FEC
// y el gran libro, para que el nº de escritura sea el mismo en los dos. Las escrituras de apertura
// (diario AN, documento_tipo 'apertura') van siempre las primeras.
export function numerarEscrituras(asientos: AsientoFec[], ejercicio: { inicio: string; fin: string }): EscrituraFec[] {
  const delEjercicio = asientos.filter((a) => a.fecha >= ejercicio.inicio && a.fecha <= ejercicio.fin);
  const lotes = new Map<string, AsientoFec[]>();
  for (const a of delEjercicio) {
    const clave = [a.documento_tipo, a.documento_id, a.tipo_evento, a.pago_id ?? '', a.fecha, a.created_at].join('|');
    const lote = lotes.get(clave);
    if (lote) lote.push(a);
    else lotes.set(clave, [a]);
  }
  const esApertura = (l: AsientoFec[]) => (l[0].documento_tipo === 'apertura' ? 0 : 1);
  const ordenados = Array.from(lotes.values()).sort(
    (x, y) => esApertura(x) - esApertura(y) || x[0].created_at.localeCompare(y[0].created_at) || x[0].fecha.localeCompare(y[0].fecha),
  );
  const contadores = new Map<string, number>();
  return ordenados.map((lote) => {
    const { codigo, nombre } = diario(lote[0]);
    const n = (contadores.get(codigo) ?? 0) + 1;
    contadores.set(codigo, n);
    return { codigo, nombre, numero: `${codigo}${String(n).padStart(5, '0')}`, asientos: lote };
  });
}

// Asientos de apertura (tabla asientos_apertura) en el formato del FEC: una sola escritura del
// diario AN, fechada el primer día del ejercicio.
export function aperturaComoAsientosFec(
  apertura: { id: string; ejercicio: number; fecha: string; cuenta: string; debe: number; haber: number; concepto: string; created_at: string }[],
): AsientoFec[] {
  return apertura.map((a) => ({
    id: a.id,
    fecha: a.fecha,
    cuenta: a.cuenta,
    debe: Number(a.debe),
    haber: Number(a.haber),
    concepto: a.concepto,
    documento_tipo: 'apertura',
    documento_id: `AN${a.ejercicio}`,
    tipo_evento: 'creacion',
    pago_id: null,
    // Toda la apertura es un único lote aunque las filas tengan created_at distintos por milisegundos.
    created_at: apertura[0].created_at,
  }));
}

export function construirFec(
  asientos: AsientoFec[],
  ejercicio: { inicio: string; fin: string },
  referencias: Map<string, string>,
): string {
  const lineas = [CABECERA.join('\t')];
  for (const { codigo, nombre, numero, asientos: lote } of numerarEscrituras(asientos, ejercicio)) {
    const pieza = referencias.get(lote[0].documento_id) ?? lote[0].documento_id.slice(0, 8);
    for (const a of lote) {
      lineas.push(
        [
          codigo,
          nombre,
          numero,
          fechaFec(a.fecha),
          a.cuenta,
          limpio(etiquetaCuenta(a.cuenta).replace(/^[^·]+·\s*/, '')),
          '',
          '',
          limpio(pieza),
          fechaFec(a.fecha),
          limpio(a.concepto),
          importeFec(a.debe),
          importeFec(a.haber),
          '',
          '',
          fechaParisFec(a.created_at),
          '',
          '',
        ].join('\t'),
      );
    }
  }
  return lineas.join('\r\n') + '\r\n';
}

// ISO 8859-15: igual que Latin-1 salvo 8 posiciones (€, Š, š, Ž, ž, Œ, œ, Ÿ).
const LATIN9: Record<string, number> = { '€': 0xa4, Š: 0xa6, š: 0xa8, Ž: 0xb4, ž: 0xb8, Œ: 0xbc, œ: 0xbd, Ÿ: 0xbe };

// Signos tipográficos que no existen en ISO 8859-15 y salían como «?» en el fichero (los conceptos del
// libro llevan raya larga y apóstrofo curvo): se pasan a su equivalente simple.
const SIMPLES: Record<string, string> = { '—': '-', '–': '-', '’': "'", '‘': "'", '“': '"', '”': '"', '…': '.' };

export function codificarLatin9(texto: string): Uint8Array<ArrayBuffer> {
  const bytes = new Uint8Array(texto.length);
  let i = 0;
  for (const original of texto) {
    const caracter = SIMPLES[original] ?? original;
    const especial = LATIN9[caracter];
    const codigo = caracter.codePointAt(0) ?? 63;
    bytes[i++] = especial ?? (codigo < 256 && ![0xa4, 0xa6, 0xa8, 0xb4, 0xb8, 0xbc, 0xbd, 0xbe].includes(codigo) ? codigo : 63);
  }
  return bytes.slice(0, i);
}

// --- Validador (formato del art. A47 A-1 LPF) --------------------------------------------------
// Comprobaciones previas del fichero generado; la validación oficial es la del programa Test Compta
// Demat de la DGFiP, que tiene que pasar Gabriel.

export type ProblemaFec = { linea: number | null; mensaje: string };

// Columnas que no pueden ir vacías (CompAuxNum/Lib, EcritureLet, DateLet, Montantdevise e Idevise
// son opcionales si no hay auxiliar, lettrage ni divisa).
const OBLIGATORIAS = [
  'JournalCode',
  'JournalLib',
  'EcritureNum',
  'EcritureDate',
  'CompteNum',
  'CompteLib',
  'PieceRef',
  'PieceDate',
  'EcritureLib',
  'Debit',
  'Credit',
  'ValidDate',
];

function fechaFecValida(v: string): boolean {
  if (!/^\d{8}$/.test(v)) return false;
  const a = Number(v.slice(0, 4));
  const m = Number(v.slice(4, 6));
  const d = Number(v.slice(6, 8));
  const fecha = new Date(Date.UTC(a, m - 1, d));
  return fecha.getUTCFullYear() === a && fecha.getUTCMonth() === m - 1 && fecha.getUTCDate() === d;
}

function centimos(v: string): number | null {
  if (!/^-?\d+(,\d{1,2})?$/.test(v)) return null;
  return Math.round(Number(v.replace(',', '.')) * 100);
}

export function validarFec(contenido: string, ejercicio?: { inicio: string; fin: string }): ProblemaFec[] {
  const problemas: ProblemaFec[] = [];
  const filas = contenido.split(/\r?\n/);
  if (filas[filas.length - 1] === '') filas.pop();
  if (filas.length === 0) return [{ linea: null, mensaje: 'El fichero está vacío.' }];

  const cabecera = filas[0].split('\t');
  if (cabecera.length !== 18) {
    problemas.push({
      linea: 1,
      mensaje: filas[0].includes('|')
        ? 'La cabecera usa «|» como separador: este programa genera el FEC con tabulador.'
        : `La cabecera tiene ${cabecera.length} columnas separadas por tabulador (deben ser 18).`,
    });
    return problemas;
  }
  CABECERA.forEach((nombre, i) => {
    if (cabecera[i] !== nombre) problemas.push({ linea: 1, mensaje: `Columna ${i + 1}: se esperaba «${nombre}» y hay «${cabecera[i]}».` });
  });

  const desde = ejercicio ? fechaFec(ejercicio.inicio) : null;
  const hasta = ejercicio ? fechaFec(ejercicio.fin) : null;
  const escrituras = new Map<string, { diario: string; fecha: string; saldo: number; primeraLinea: number }>();
  const numerosPorDiario = new Map<string, Set<number>>();

  for (let i = 1; i < filas.length; i++) {
    const n = i + 1;
    const campos = filas[i].split('\t');
    if (campos.length !== 18) {
      problemas.push({ linea: n, mensaje: `Tiene ${campos.length} columnas (deben ser 18).` });
      continue;
    }
    const valor = (nombre: string) => campos[CABECERA.indexOf(nombre)];
    for (const nombre of OBLIGATORIAS) {
      if (!valor(nombre).trim()) problemas.push({ linea: n, mensaje: `${nombre} está vacío.` });
    }
    for (const nombre of ['EcritureDate', 'PieceDate', 'ValidDate', 'DateLet']) {
      const v = valor(nombre);
      if (v && !fechaFecValida(v)) problemas.push({ linea: n, mensaje: `${nombre} «${v}» no es una fecha AAAAMMJJ válida.` });
    }
    const fecha = valor('EcritureDate');
    if (desde && hasta && fechaFecValida(fecha) && (fecha < desde || fecha > hasta)) {
      problemas.push({ linea: n, mensaje: `EcritureDate ${fecha} fuera del ejercicio.` });
    }
    const debe = centimos(valor('Debit'));
    const haber = centimos(valor('Credit'));
    if (debe === null || haber === null) {
      problemas.push({ linea: n, mensaje: 'Debit/Credit no son importes con coma decimal (p. ej. 1234,56).' });
      continue;
    }
    if (debe < 0 || haber < 0) problemas.push({ linea: n, mensaje: 'Importe negativo en Debit o Credit.' });
    if (debe === 0 && haber === 0) problemas.push({ linea: n, mensaje: 'Línea sin importe (Debit y Credit a 0).' });

    const diarioLinea = valor('JournalCode');
    const num = valor('EcritureNum');
    const escritura = escrituras.get(num);
    if (escritura) {
      if (escritura.diario !== diarioLinea) problemas.push({ linea: n, mensaje: `La escritura ${num} mezcla los diarios ${escritura.diario} y ${diarioLinea}.` });
      if (escritura.fecha !== fecha) problemas.push({ linea: n, mensaje: `La escritura ${num} tiene más de una EcritureDate.` });
      escritura.saldo += debe - haber;
    } else {
      escrituras.set(num, { diario: diarioLinea, fecha, saldo: debe - haber, primeraLinea: n });
      const m = num.match(/(\d+)$/);
      if (!m) problemas.push({ linea: n, mensaje: `EcritureNum «${num}» no termina en un número correlativo.` });
      else {
        const usados = numerosPorDiario.get(diarioLinea) ?? new Set<number>();
        usados.add(Number(m[1]));
        numerosPorDiario.set(diarioLinea, usados);
      }
    }
  }

  for (const [num, e] of escrituras) {
    if (e.saldo !== 0) {
      problemas.push({ linea: e.primeraLinea, mensaje: `La escritura ${num} no cuadra (diferencia ${(e.saldo / 100).toFixed(2).replace('.', ',')}).` });
    }
  }
  for (const [codigo, usados] of numerosPorDiario) {
    const faltan: number[] = [];
    const maximo = Math.max(...usados);
    for (let k = 1; k <= maximo; k++) if (!usados.has(k)) faltan.push(k);
    if (faltan.length > 0) {
      problemas.push({
        linea: null,
        mensaje: `Diario ${codigo}: la numeración de escrituras no es continua (faltan ${faltan.slice(0, 5).join(', ')}${faltan.length > 5 ? '…' : ''}).`,
      });
    }
  }
  return problemas;
}

export function nombreFicheroFec(siren: string, finEjercicio: string): string {
  return `${siren.replace(/\D/g, '')}FEC${fechaFec(finEjercicio)}.txt`;
}
