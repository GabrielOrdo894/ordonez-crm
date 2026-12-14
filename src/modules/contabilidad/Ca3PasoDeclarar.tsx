import { BotonExportar } from '../../components/ui/BotonExportar';
import { BotonCopiar } from '../fiscalidad/base/BotonCopiar';
import { Ca3Casilla } from './Ca3Casilla';
import { textoCopiarTodo, type Fila } from './calculoCa3';

const GRUPOS: { titulo: string; lineas: string[] }[] = [
  { titulo: 'A — Operaciones del mes (bases sin TVA)', lineas: ['A1', 'A3', 'B2', 'A4', 'B5', 'E1', 'E2', 'F2'] },
  { titulo: 'B — TVA bruta', lineas: ['08', '09', '9B', 'I1', '10', '11', '15', '16', '17'] },
  { titulo: 'TVA deducible', lineas: ['19', '20', '24', '21', '22', '23'] },
  { titulo: 'Resultado', lineas: ['25', '26', '27', '28', '32'] },
];
// Totales que se enseñan aunque valgan 0: el formulario los pide.
const SIEMPRE = ['16', '23', '28', '32'];

function conImporte(f: Fila) {
  return (f.base ?? 0) !== 0 || (f.taxe ?? 0) !== 0 || SIEMPRE.includes(f.linea);
}

// Paso 2 del asistente: lo que se copia en impots.gouv.fr, casilla a casilla, en euros enteros.
export function Ca3PasoDeclarar({ filas, mesISO }: { filas: Fila[]; mesISO: string }) {
  const ceros = filas.filter((f) => !conImporte(f));
  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
        <p className="text-sm text-gray-700">Esto es lo que se copia en impots.gouv.fr (espace professionnel → CA3), en euros enteros.</p>
        <div className="flex gap-2">
          <BotonCopiar texto={textoCopiarTodo(filas)} etiqueta="Copiar todo" descripcion="todas las casillas con importe" variante="primario" />
          <BotonExportar
            nombreArchivo={`declaration_tva_${mesISO}.csv`}
            filas={filas}
            columnas={[
              { key: 'linea', label: 'Ligne' },
              { key: 'label', label: 'Concepto' },
              { key: 'base', label: 'Base HT', valor: (f) => (f.base != null ? String(f.base) : '') },
              { key: 'taxe', label: 'Taxe', valor: (f) => (f.taxe != null ? String(f.taxe) : '') },
            ]}
          />
        </div>
      </div>
      {GRUPOS.map((g) => {
        const lineas = g.lineas.map((l) => filas.find((f) => f.linea === l)).filter((f): f is Fila => !!f && conImporte(f));
        if (lineas.length === 0) return null;
        return (
          <section key={g.titulo} className="mt-4">
            <h3 className="text-xs uppercase tracking-wide font-semibold text-brand bg-brand-light rounded-sm px-2.5 py-1.5">{g.titulo}</h3>
            <ul>
              {lineas.map((f) => (
                <Ca3Casilla key={f.linea} fila={f} />
              ))}
            </ul>
          </section>
        );
      })}
      {ceros.length > 0 && (
        <p className="text-xs text-gray-500 mt-3">
          A 0 este mes (se dejan vacías): {ceros.map((f) => f.linea).join(', ')}.
        </p>
      )}
    </div>
  );
}
