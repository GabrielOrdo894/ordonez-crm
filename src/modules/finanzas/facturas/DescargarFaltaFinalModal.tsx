import { useState } from 'react';
import { Modal } from '../../../components/ui/Modal';
import { useToast } from '../../../hooks/useToast';
import { exportarCSV } from '../../../lib/exportarCSV';
import { hoyLocalIso } from '../../../lib/fechas';
import {
  generarPdfFaltaFacturaFinal,
  TEXTOS_FALTA_FINAL,
  type FilaFaltaFinal,
  type IdiomaListado,
} from '../../../lib/generarPdfFaltaFacturaFinal';
import { formatearPrecio } from '../lineas';

export type FilaDescarga = FilaFaltaFinal & { id: string; idioma: IdiomaListado; obraEs: string; obraFr: string };

type Idioma = IdiomaListado | 'segun';
type Formato = 'pdf' | 'csv';

// Ventana de «Descargar listado» de «Falta factura final» (petición de Gabriel 2026-12-14): idioma (español,
// francés o el de cada presupuesto), formato (PDF o CSV) y qué presupuestos entran.
export function DescargarFaltaFinalModal({ filas, onClose }: { filas: FilaDescarga[]; onClose: () => void }) {
  const toast = useToast();
  const [idioma, setIdioma] = useState<Idioma>('es');
  const [formato, setFormato] = useState<Formato>('pdf');
  const [elegidos, setElegidos] = useState<Set<string>>(() => new Set(filas.map((f) => f.id)));
  const [generando, setGenerando] = useState(false);

  const alternar = (id: string) =>
    setElegidos((prev) => {
      const s = new Set(prev);
      if (s.has(id)) s.delete(id);
      else s.add(id);
      return s;
    });

  const seleccion = filas.filter((f) => elegidos.has(f.id));
  // «Según presupuesto»: un fichero por idioma (si todos son del mismo idioma, uno solo).
  const lotes: { idioma: IdiomaListado; filas: FilaDescarga[] }[] =
    idioma === 'segun'
      ? (['es', 'fr'] as const).map((i) => ({ idioma: i, filas: seleccion.filter((f) => f.idioma === i) })).filter((l) => l.filas.length)
      : [{ idioma, filas: seleccion }];
  // Todo el listado en el idioma elegido, también el título de la obra.
  const enIdioma = (fs: FilaDescarga[], i: IdiomaListado) => fs.map((f) => ({ ...f, obra: i === 'fr' ? f.obraFr : f.obraEs }));

  const guardar = (blob: Blob, nombre: string) => {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = nombre;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const descargar = async () => {
    setGenerando(true);
    try {
      for (const l of lotes) {
        const sufijo = lotes.length > 1 ? `-${l.idioma}` : '';
        const base = `${l.idioma === 'fr' ? 'devis-facture-finale' : 'falta-factura-final'}-${hoyLocalIso()}${sufijo}`;
        if (formato === 'pdf') {
          guardar(await generarPdfFaltaFacturaFinal(enIdioma(l.filas, l.idioma), l.idioma), `${base}.pdf`);
        } else {
          const t = TEXTOS_FALTA_FINAL[l.idioma];
          exportarCSV(
            `${base}.csv`,
            [
              { key: 'numero', label: t.presupuesto },
              { key: 'cliente', label: t.cliente },
              { key: 'direccion', label: t.direccion },
              { key: 'obra', label: t.obra },
              { key: 'pais', label: t.pais },
              { key: 'total', label: t.total },
              { key: 'cobrado', label: t.cobrado },
              { key: 'pendiente', label: t.pendiente },
            ],
            enIdioma(l.filas, l.idioma).map((f) => ({
              numero: f.numero,
              cliente: f.cliente,
              direccion: f.direccion,
              obra: f.obra,
              pais: t.paises[f.pais],
              total: formatearPrecio(f.total),
              cobrado: formatearPrecio(f.cobrado),
              pendiente: formatearPrecio(f.pendiente),
            })),
          );
        }
      }
      onClose();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'No se pudo generar el listado');
    } finally {
      setGenerando(false);
    }
  };

  const opcion = (activa: boolean) =>
    `px-3 py-1.5 rounded-sm text-sm border transition-colors ${
      activa ? 'bg-brand text-white border-brand' : 'bg-white text-gray-700 border-gray-200 hover:border-brand'
    }`;

  return (
    <Modal
      open
      onClose={onClose}
      title="Descargar listado · Falta factura final"
      footer={
        <div className="flex items-center justify-end gap-2">
          <button type="button" onClick={onClose} className="bg-white border border-gray-200 text-gray-700 px-3 py-1.5 rounded-sm text-sm">
            Cancelar
          </button>
          <button
            type="button"
            onClick={descargar}
            disabled={generando || seleccion.length === 0}
            className="bg-brand text-white px-3 py-1.5 rounded-sm text-sm disabled:opacity-60"
          >
            {generando ? 'Generando…' : `Descargar ${lotes.length > 1 ? `${lotes.length} ficheros` : formato.toUpperCase()}`}
          </button>
        </div>
      }
    >
      <div className="space-y-5">
        <div>
          <p className="text-xs uppercase tracking-wide text-gray-400 mb-2">Idioma</p>
          <div className="flex flex-wrap gap-2">
            <button type="button" className={opcion(idioma === 'es')} onClick={() => setIdioma('es')}>Español</button>
            <button type="button" className={opcion(idioma === 'fr')} onClick={() => setIdioma('fr')}>Français</button>
            <button type="button" className={opcion(idioma === 'segun')} onClick={() => setIdioma('segun')}>Según cada presupuesto</button>
          </div>
          {idioma === 'segun' && (
            <p className="text-xs text-gray-500 mt-1.5">
              Cada presupuesto va en el idioma en que se hizo: si hay de los dos, se descarga un fichero en español y otro en francés.
            </p>
          )}
        </div>

        <div>
          <p className="text-xs uppercase tracking-wide text-gray-400 mb-2">Formato</p>
          <div className="flex gap-2">
            <button type="button" className={opcion(formato === 'pdf')} onClick={() => setFormato('pdf')}>PDF</button>
            <button type="button" className={opcion(formato === 'csv')} onClick={() => setFormato('csv')}>Excel (CSV)</button>
          </div>
        </div>

        <div>
          <div className="flex items-center gap-3 mb-2">
            <p className="text-xs uppercase tracking-wide text-gray-400">
              Presupuestos · {seleccion.length} de {filas.length}
            </p>
            <button type="button" className="text-xs text-brand hover:underline" onClick={() => setElegidos(new Set(filas.map((f) => f.id)))}>
              Todos
            </button>
            <button type="button" className="text-xs text-brand hover:underline" onClick={() => setElegidos(new Set())}>
              Ninguno
            </button>
          </div>
          <ul className="border border-gray-200 rounded-sm divide-y divide-gray-100 max-h-72 overflow-y-auto">
            {filas.map((f) => (
              <li key={f.id}>
                <label className="flex items-center gap-3 px-3 py-2 cursor-pointer hover:bg-brand-light">
                  <input type="checkbox" checked={elegidos.has(f.id)} onChange={() => alternar(f.id)} className="accent-[#1a5c38]" />
                  <span className="font-medium text-gray-900 w-28 shrink-0 whitespace-nowrap">{f.numero}</span>
                  <span className="text-gray-600 flex-1 min-w-0 truncate">{f.cliente}</span>
                  <span className="text-xs text-gray-400 w-8 shrink-0">{f.idioma.toUpperCase()}</span>
                  <span className="tabular-nums font-semibold text-gray-900 shrink-0">{formatearPrecio(f.pendiente)}</span>
                </label>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </Modal>
  );
}
