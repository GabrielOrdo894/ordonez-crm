import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { supabase } from '../../lib/supabase';
import { Table } from '../../components/ui/Table';
import { Select } from '../../components/ui/Select';
import { BotonExportar } from '../../components/ui/BotonExportar';
import { etiquetaCuenta } from '../../lib/asientosContables';
import { limitesEjercicio } from '../fiscalidad/calculos';
import { useGastosSinClasificar } from './useGastosSinClasificar';
import { useAsientosContables } from './useAsientosContables';
import { formatearPrecio } from '../finanzas/lineas';
import { ArrowLeft, FileDown } from 'lucide-react';
import { Button } from '../../components/ui/Button';
import { useToast } from '../../hooks/useToast';
import { fechaVisitaCorta } from '../../lib/fechas';
import { conAvisoDescarga } from '../../lib/conAvisoDescarga';
import { construirGranLibro } from '../../lib/granLibro';
import { generarPdfGranLibro } from '../../lib/generarPdfGranLibro';
import { CabeceraContable } from './CabeceraContable';

const PRIMER_EJERCICIO = 2026;

// Cuentas de gestión (clases 6 y 7): solo cuentan los movimientos del ejercicio. El resto (balance)
// se acumula desde el inicio hasta el cierre del ejercicio — sin asiento de cierre, es su saldo real
// a esa fecha (auditoría contable 2026-09-29: antes se sumaba todo el histórico, mezclando años).
function esCuentaDeGestion(cuenta: string) {
  return cuenta.startsWith('6') || cuenta.startsWith('7');
}

type CuentaMayor = {
  id: string;
  cuenta: string;
  totalDebe: number;
  totalHaber: number;
  saldo: number;
};

// Formato exacto que pide Edifiscale para importar la "balance comptable" y auto-rellenar la
// liasse fiscale (modelo real entregado por Edifiscale, ver negocio/documentos legales/modele-balance.csv):
// código de cuenta a 6 dígitos (relleno con ceros a la derecha, convención PCG estándar) y los
// importes con coma decimal en vez de punto.
function codigoPcg6(cuenta: string): string {
  return cuenta.padEnd(6, '0');
}

function nombreCuentaSinCodigo(cuenta: string): string {
  return etiquetaCuenta(cuenta).replace(/^[^·]+·\s*/, '');
}

function importeComaDecimal(n: number): string {
  return n.toFixed(2).replace('.', ',');
}

type FilaCsvGranLibro = { cuenta: string; fecha: string; diario: string; numero: string; concepto: string; debe: number; haber: number; saldo: number };

const COLUMNAS_CSV_GRAN_LIBRO = [
  { key: 'cuenta', label: 'Cuenta', valor: (f: FilaCsvGranLibro) => etiquetaCuenta(f.cuenta) },
  { key: 'fecha', label: 'Fecha' },
  { key: 'diario', label: 'Diario' },
  { key: 'numero', label: 'Nº escritura' },
  { key: 'concepto', label: 'Concepto' },
  { key: 'debe', label: 'Debe', valor: (f: FilaCsvGranLibro) => importeComaDecimal(f.debe) },
  { key: 'haber', label: 'Haber', valor: (f: FilaCsvGranLibro) => importeComaDecimal(f.haber) },
  { key: 'saldo', label: 'Saldo', valor: (f: FilaCsvGranLibro) => importeComaDecimal(f.saldo) },
];

export default function LibroMayorPage() {
  const toast = useToast();
  const sinClasificar = useGastosSinClasificar();
  const [anio, setAnio] = useState(new Date().getFullYear());
  const [cuentaAbierta, setCuentaAbierta] = useState<string | null>(null);
  const [generandoPdf, setGenerandoPdf] = useState(false);
  const ejercicio = limitesEjercicio(anio);

  const { data: asientos, isLoading } = useAsientosContables();

  // Salvaguarda de integridad — mismo motivo que LibroDiarioPage.tsx.
  const { data: totalReal } = useQuery({
    queryKey: ['asientos_contables', 'count'],
    queryFn: async () => {
      const { count, error } = await supabase.from('asientos_contables').select('id', { count: 'exact', head: true });
      if (error) throw error;
      return count ?? 0;
    },
  });
  const truncado = totalReal != null && asientos != null && totalReal > asientos.length;

  const cuentas = useMemo<CuentaMayor[]>(() => {
    const porCuenta = new Map<string, { totalDebe: number; totalHaber: number }>();
    // El libro no lleva asientos de cierre: el resultado de los ejercicios anteriores (sus cuentas 6
    // y 7) entra aquí como report à nouveau (110 si es beneficio, 119 si es pérdida). Sin él, la
    // balanza de 2027 en adelante no cuadraba y el CSV de Edifiscale tampoco (auditoría 2026-10-01).
    let resultadosAnteriores = 0;
    for (const a of asientos ?? []) {
      if (a.fecha > ejercicio.fin) continue;
      if (esCuentaDeGestion(a.cuenta) && a.fecha < ejercicio.inicio) {
        resultadosAnteriores += a.debe - a.haber;
        continue;
      }
      const actual = porCuenta.get(a.cuenta) ?? { totalDebe: 0, totalHaber: 0 };
      actual.totalDebe += a.debe;
      actual.totalHaber += a.haber;
      porCuenta.set(a.cuenta, actual);
    }
    if (Math.abs(resultadosAnteriores) >= 0.005) {
      const cuentaRan = resultadosAnteriores < 0 ? '110' : '119';
      const actual = porCuenta.get(cuentaRan) ?? { totalDebe: 0, totalHaber: 0 };
      if (resultadosAnteriores > 0) actual.totalDebe += resultadosAnteriores;
      else actual.totalHaber += -resultadosAnteriores;
      porCuenta.set(cuentaRan, actual);
    }
    return Array.from(porCuenta.entries())
      .map(([cuenta, t]) => ({ id: cuenta, cuenta, totalDebe: t.totalDebe, totalHaber: t.totalHaber, saldo: t.totalDebe - t.totalHaber }))
      .sort((a, b) => a.cuenta.localeCompare(b.cuenta));
  }, [asientos, ejercicio.inicio, ejercicio.fin]);

  // Gran libro: movimientos por cuenta con report à nouveau y saldo acumulado.
  const granLibro = useMemo(
    () => construirGranLibro(asientos ?? [], { inicio: ejercicio.inicio, fin: ejercicio.fin }),
    [asientos, ejercicio.inicio, ejercicio.fin],
  );
  const detalle = cuentaAbierta ? granLibro.find((g) => g.cuenta === cuentaAbierta) : undefined;
  const filasCsvGranLibro = useMemo(
    () =>
      granLibro.flatMap((g) => [
        ...(g.aNouveau !== 0
          ? [{ cuenta: g.cuenta, fecha: ejercicio.inicio, diario: 'AN', numero: '', concepto: 'Report à nouveau', debe: Math.max(0, g.aNouveau), haber: Math.max(0, -g.aNouveau), saldo: g.aNouveau }]
          : []),
        ...g.movimientos.map((m) => ({ cuenta: g.cuenta, ...m })),
      ]),
    [granLibro, ejercicio.inicio],
  );

  const descargarPdfGranLibro = async () => {
    setGenerandoPdf(true);
    try {
      await conAvisoDescarga(() => generarPdfGranLibro(ejercicio, granLibro), toast);
    } catch (error) {
      toast.error((error as Error).message);
    } finally {
      setGenerandoPdf(false);
    }
  };

  if (detalle) {
    return (
      <div>
        <div className="mb-4 flex items-center gap-2 flex-wrap">
          <Button size="sm" variant="secondary" onClick={() => setCuentaAbierta(null)}>
            <ArrowLeft size={14} className="inline mr-1 -mt-0.5" />
            Libro mayor
          </Button>
          <h2 className="text-[22px] leading-tight font-bold tracking-tight text-gray-900">
            {etiquetaCuenta(detalle.cuenta)} — ejercicio {anio}
          </h2>
          <div className="ml-auto">
            <BotonExportar
              nombreArchivo={`gran_libro_${detalle.cuenta}_${anio}.csv`}
              filas={filasCsvGranLibro.filter((f) => f.cuenta === detalle.cuenta)}
              columnas={COLUMNAS_CSV_GRAN_LIBRO}
            />
          </div>
        </div>
        <div className="bg-surface border border-gray-200 rounded-sm overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-brand-light text-brand text-xs uppercase tracking-wide font-semibold">
                <th className="text-left px-3 py-2">Fecha</th>
                <th className="text-left px-3 py-2">Diario</th>
                <th className="text-left px-3 py-2">Nº</th>
                <th className="text-left px-3 py-2">Concepto</th>
                <th className="text-right px-3 py-2">Debe</th>
                <th className="text-right px-3 py-2">Haber</th>
                <th className="text-right px-3 py-2">Saldo</th>
              </tr>
            </thead>
            <tbody>
              <tr className="bg-gray-50 font-medium">
                <td className="px-3 py-1.5">{fechaVisitaCorta(ejercicio.inicio)}</td>
                <td className="px-3 py-1.5">AN</td>
                <td className="px-3 py-1.5"></td>
                <td className="px-3 py-1.5">Report à nouveau</td>
                <td className="px-3 py-1.5 text-right">{detalle.aNouveau > 0 ? formatearPrecio(detalle.aNouveau) : '—'}</td>
                <td className="px-3 py-1.5 text-right">{detalle.aNouveau < 0 ? formatearPrecio(-detalle.aNouveau) : '—'}</td>
                <td className="px-3 py-1.5 text-right">{formatearPrecio(detalle.aNouveau)}</td>
              </tr>
              {detalle.movimientos.map((m, i) => (
                <tr key={i} className="border-t border-gray-100 hover:bg-brand-light">
                  <td className="px-3 py-1.5 whitespace-nowrap">{fechaVisitaCorta(m.fecha)}</td>
                  <td className="px-3 py-1.5">{m.diario}</td>
                  <td className="px-3 py-1.5 whitespace-nowrap">{m.numero}</td>
                  <td className="px-3 py-1.5">{m.concepto}</td>
                  <td className="px-3 py-1.5 text-right">{m.debe > 0 ? formatearPrecio(m.debe) : '—'}</td>
                  <td className="px-3 py-1.5 text-right">{m.haber > 0 ? formatearPrecio(m.haber) : '—'}</td>
                  <td className="px-3 py-1.5 text-right">{formatearPrecio(m.saldo)}</td>
                </tr>
              ))}
              <tr className="border-t border-gray-200 font-semibold">
                <td className="px-3 py-2" colSpan={4}>
                  Total del ejercicio
                </td>
                <td className="px-3 py-2 text-right">{formatearPrecio(detalle.totalDebe)}</td>
                <td className="px-3 py-2 text-right">{formatearPrecio(detalle.totalHaber)}</td>
                <td className="px-3 py-2 text-right">{formatearPrecio(detalle.saldoFinal)}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>
    );
  }

  return (
    <div>
      <CabeceraContable
        titulo="Libro mayor"
        descripcion="Saldo de cada cuenta PCG (debe − haber). Pulsa una cuenta para ver sus movimientos del ejercicio."
        ayuda={
          <>
            Asientos del libro diario agrupados por cuenta PCG, con saldo (debe − haber). Cuentas de gasto/venta:
            saldo positivo = gasto/venta acumulado. Cuenta 512 (banco): saldo = caja aproximada de la actividad de
            Francia registrada aquí. Pulsa una cuenta para ver sus movimientos del ejercicio (gran libro).
          </>
        }
      />
      <div className="mb-4 flex items-start justify-end gap-2 flex-wrap">
        <div className="flex items-center gap-2 flex-wrap">
          <Select
            options={Array.from({ length: new Date().getFullYear() - PRIMER_EJERCICIO + 1 }, (_, i) => PRIMER_EJERCICIO + i).map((a) => ({
              value: String(a),
              label: `Ejercicio ${a}`,
            }))}
            value={String(anio)}
            onChange={(e) => setAnio(Number(e.target.value))}
            className="w-36"
          />
          <Button size="sm" variant="secondary" onClick={descargarPdfGranLibro} disabled={generandoPdf || isLoading || granLibro.length === 0}>
            <FileDown size={14} className="inline mr-1.5 -mt-0.5" />
            {generandoPdf ? 'Generando...' : 'Gran libro (PDF)'}
          </Button>
          <BotonExportar label="Gran libro (CSV)" nombreArchivo={`gran_libro_${anio}.csv`} filas={filasCsvGranLibro} columnas={COLUMNAS_CSV_GRAN_LIBRO} />
          <BotonExportar
            nombreArchivo={`libro_mayor_${anio}.csv`}
            filas={cuentas}
            columnas={[
              { key: 'cuenta', label: 'Cuenta', valor: (c) => etiquetaCuenta(c.cuenta) },
              { key: 'totalDebe', label: 'Total debe', valor: (c) => c.totalDebe.toFixed(2) },
              { key: 'totalHaber', label: 'Total haber', valor: (c) => c.totalHaber.toFixed(2) },
              { key: 'saldo', label: 'Saldo', valor: (c) => c.saldo.toFixed(2) },
            ]}
          />
          <BotonExportar
            label="Exportar para Edifiscale (CSV)"
            nombreArchivo={`balance-edifiscale-${anio}.csv`}
            filas={cuentas.filter((c) => Math.abs(c.saldo) >= 0.005)}
            // Balance de SALDOS del ejercicio (una columna a 0 por cuenta), como el modelo real de
            // Edifiscale — antes se exportaban los movimientos brutos (p. ej. 411 con el mismo
            // importe en Débit y en Crédit), que rellenarían mal el 2050 (auditoría 2026-09-29).
            columnas={[
              { key: 'compte', label: 'Compte', valor: (c) => codigoPcg6(c.cuenta) },
              { key: 'libelle', label: 'Libellé', valor: (c) => nombreCuentaSinCodigo(c.cuenta) },
              { key: 'debit', label: 'Débit', valor: (c) => importeComaDecimal(Math.max(0, c.saldo)) },
              { key: 'credit', label: 'Crédit', valor: (c) => importeComaDecimal(Math.max(0, -c.saldo)) },
            ]}
          />
        </div>
      </div>

      {truncado && (
        <div className="bg-red-50 border border-red-200 text-red-700 text-sm rounded-sm px-3 py-2 mb-4">
          Mostrando {asientos?.length} de {totalReal} apuntes — la consulta se ha truncado. Los saldos por cuenta de
          esta página no se pueden confiar tal cual hasta resolverlo (contacta con soporte técnico).
        </div>
      )}

      {sinClasificar.mensaje && (
        <div className="bg-amber-50 border border-amber-200 text-amber-800 text-sm rounded-sm px-3 py-2 mb-4">
          {sinClasificar.mensaje}{' '}
          <Link to="/contabilidad/gastos" className="underline font-medium">
            Ir a Gastos
          </Link>
        </div>
      )}

      <div className="bg-surface border border-gray-200 rounded-sm overflow-hidden">
        <Table
          cabecera="suave"
          loading={isLoading}
          data={cuentas}
          onRowClick={(c) => setCuentaAbierta(c.cuenta)}
          emptyMessage="Sin movimientos todavía (se generan al crear facturas y gastos de Francia)"
          columns={[
            { key: 'cuenta', label: 'Cuenta', render: (c) => etiquetaCuenta(c.cuenta) },
            { key: 'totalDebe', label: 'Total debe', render: (c) => `${formatearPrecio(c.totalDebe)}` },
            { key: 'totalHaber', label: 'Total haber', render: (c) => `${formatearPrecio(c.totalHaber)}` },
            { key: 'saldo', label: 'Saldo', render: (c) => `${formatearPrecio(c.saldo)}` },
          ]}
        />
      </div>
    </div>
  );
}
