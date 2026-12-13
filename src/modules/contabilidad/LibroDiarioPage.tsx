import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { FileDown, Search, ShieldCheck } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { Table } from '../../components/ui/Table';
import { KpiRow } from '../../components/ui/Kpi';
import { Button } from '../../components/ui/Button';
import { Select } from '../../components/ui/Select';
import { BotonExportar } from '../../components/ui/BotonExportar';
import { etiquetaCuenta } from '../../lib/asientosContables';
import { fechaVisitaCorta } from '../../lib/fechas';
import { aperturaComoAsientosFec, codificarLatin9, construirFec, nombreFicheroFec, validarFec, type ProblemaFec } from '../../lib/fec';
import { aperturaExistente } from '../../lib/aperturaEjercicio';
import { cargarEntidad } from '../../lib/pdfEmpresa';
import { useToast } from '../../hooks/useToast';
import { limitesEjercicio } from '../fiscalidad/calculos';
import { useGastosSinClasificar } from './useGastosSinClasificar';
import { useAsientosContables } from './useAsientosContables';
import { formatearPrecio, formatearPrecioEntero } from '../finanzas/lineas';
import { CabeceraContable } from './CabeceraContable';

const PRIMER_EJERCICIO = 2026;

export default function LibroDiarioPage() {
  const toast = useToast();
  const [busqueda, setBusqueda] = useState('');
  const [anioFec, setAnioFec] = useState(new Date().getFullYear());
  const [generandoFec, setGenerandoFec] = useState(false);
  // null = sin comprobar; [] = comprobado sin problemas.
  const [problemasFec, setProblemasFec] = useState<ProblemaFec[] | null>(null);
  const sinClasificar = useGastosSinClasificar();

  const { data: asientos, isLoading } = useAsientosContables();

  // FEC del ejercicio elegido: primero los asientos de apertura (diario AN) si ya se abrió.
  const generarContenidoFec = async () => {
    const [facturas, gastos, apertura] = await Promise.all([
      supabase.from('facturas').select('id, numero'),
      supabase.from('gastos').select('id, num_factura_proveedor'),
      aperturaExistente(anioFec),
    ]);
    if (facturas.error) throw facturas.error;
    if (gastos.error) throw gastos.error;
    const referencias = new Map<string, string>();
    for (const f of facturas.data ?? []) if (f.numero) referencias.set(f.id, f.numero);
    for (const g of gastos.data ?? []) if (g.num_factura_proveedor) referencias.set(g.id, g.num_factura_proveedor);
    const ejercicio = limitesEjercicio(anioFec);
    return { ejercicio, contenido: construirFec([...aperturaComoAsientosFec(apertura), ...(asientos ?? [])], ejercicio, referencias) };
  };

  const comprobarFec = async () => {
    setGenerandoFec(true);
    try {
      const { ejercicio, contenido } = await generarContenidoFec();
      setProblemasFec(validarFec(contenido, ejercicio));
    } catch (error) {
      toast.error((error as Error).message);
    } finally {
      setGenerandoFec(false);
    }
  };

  const exportarFec = async () => {
    setGenerandoFec(true);
    try {
      const { entidad } = await cargarEntidad('Francia');
      if (!entidad.siren) throw new Error('Falta el SIREN de la empresa en Configuración (datos de Francia).');
      const { ejercicio, contenido } = await generarContenidoFec();
      const blob = new Blob([codificarLatin9(contenido)], { type: 'text/plain;charset=iso-8859-15' });
      const url = URL.createObjectURL(blob);
      const enlace = document.createElement('a');
      enlace.href = url;
      enlace.download = nombreFicheroFec(entidad.siren, ejercicio.fin);
      enlace.click();
      URL.revokeObjectURL(url);
    } catch (error) {
      toast.error((error as Error).message);
    } finally {
      setGenerandoFec(false);
    }
  };

  // Salvaguarda de integridad: ahora se carga todo por páginas (useAsientosContables), así que
  // esto solo avisaría si algo fallara a mitad de la carga.
  const { data: totalReal } = useQuery({
    queryKey: ['asientos_contables', 'count'],
    queryFn: async () => {
      const { count, error } = await supabase.from('asientos_contables').select('id', { count: 'exact', head: true });
      if (error) throw error;
      return count ?? 0;
    },
  });
  const truncado = totalReal != null && asientos != null && totalReal > asientos.length;

  // Control documento ↔ asiento (auditoría 2026-09-29): toda factura de Francia de la EURL y todo gasto
  // pagado de Francia debe tener su asiento vivo. Ya pasó con AC-2026-0021 (se guardó sin asiento) y
  // nada lo detectaba. Consultas con claves propias (no las compartidas ['facturas']/['gastos']).
  const { data: documentosContables } = useQuery({
    queryKey: ['libro-diario', 'documentos-contables'],
    queryFn: async () => {
      const [facturas, gastos, pagos] = await Promise.all([
        supabase.from('facturas').select('id, numero').eq('pais', 'Francia').eq('estructura_anterior', false).is('eliminado_en', null),
        supabase.from('gastos').select('id, descripcion, fecha').eq('pais', 'Francia').eq('estado_gasto', 'pagado'),
        // Cada pago activo de una factura de la EURL tiene que tener su asiento de cobro (pago_id).
        supabase
          .from('pagos_factura')
          .select('id, fecha, facturas!inner(numero)')
          .is('anulado_en', null)
          .eq('facturas.pais', 'Francia')
          .eq('facturas.estructura_anterior', false)
          .is('facturas.eliminado_en', null),
      ]);
      if (facturas.error) throw facturas.error;
      if (gastos.error) throw gastos.error;
      if (pagos.error) throw pagos.error;
      return {
        facturas: (facturas.data ?? []).map((f) => ({ id: f.id as string, nombre: (f.numero as string | null) ?? 'Factura' })),
        gastos: (gastos.data ?? []).map((g) => ({ id: g.id as string, nombre: `${(g.descripcion as string | null) ?? 'Gasto'} (${g.fecha ?? ''})` })),
        pagos: ((pagos.data ?? []) as unknown as { id: string; fecha: string; facturas: { numero: string | null } }[]).map((p) => ({
          id: p.id,
          nombre: `Cobro de ${p.facturas.numero ?? 'factura'} (${p.fecha})`,
        })),
      };
    },
  });
  const sinAsiento = useMemo(() => {
    if (!documentosContables || !asientos) return [];
    // Documento (emisión) o pago (cobro) con algún saldo vivo en el libro.
    const vivos = new Set<string>();
    const netos = new Map<string, number>();
    for (const a of asientos) {
      const id = a.tipo_evento === 'creacion' ? a.documento_id : a.pago_id;
      if (!id) continue;
      const clave = `${id}|${a.cuenta}`;
      netos.set(clave, (netos.get(clave) ?? 0) + a.debe - a.haber);
    }
    for (const [clave, neto] of netos) if (Math.abs(neto) >= 0.005) vivos.add(clave.split('|')[0]);
    return [...documentosContables.facturas, ...documentosContables.gastos, ...documentosContables.pagos].filter((d) => !vivos.has(d.id));
  }, [documentosContables, asientos]);

  const filtrados = useMemo(() => {
    const q = busqueda.trim().toLowerCase();
    // Orden aplicado aquí y no solo en el queryFn: la queryKey la comparten otras pantallas sin el
    // mismo .order() y Tanstack Query cachea el resultado de la primera que carga (mismo bug ya
    // corregido en Facturas/Presupuestos; hallazgo real de Gabriel 2026-09-25).
    const lista = [...(asientos ?? [])].sort((a, b) => b.fecha.localeCompare(a.fecha));
    if (!q) return lista;
    return lista.filter((a) => a.concepto.toLowerCase().includes(q) || a.cuenta.includes(q));
  }, [asientos, busqueda]);

  const kpis = useMemo(() => {
    const lista = asientos ?? [];
    const totalDebe = lista.reduce((s, a) => s + a.debe, 0);
    const totalHaber = lista.reduce((s, a) => s + a.haber, 0);
    return [
      { label: 'Asientos', valor: lista.length },
      { label: 'Total debe', valor: `${formatearPrecioEntero(totalDebe)}` },
      { label: 'Total haber', valor: `${formatearPrecioEntero(totalHaber)}` },
      { label: 'Descuadre', valor: `${formatearPrecio((totalDebe - totalHaber))}`, acento: Math.abs(totalDebe - totalHaber) > 0.01 },
    ];
  }, [asientos]);

  return (
    <div>
      <CabeceraContable
        titulo="Libro diario"
        descripcion="Asientos en orden cronológico (PCG francés). Solo lectura: un asiento se corrige con otro, nunca se edita."
        ayuda={
          <>
            Registro cronológico de asientos contables (PCG francés), generado automáticamente al crear facturas y
            gastos de Francia. Solo lectura — un asiento nunca se edita ni se borra, se corrige con uno nuevo.
          </>
        }
      />

      {truncado && (
        <div className="bg-red-50 border border-red-200 text-red-700 text-sm rounded-sm px-3 py-2 mb-4">
          Mostrando {asientos?.length} de {totalReal} apuntes — la consulta se ha truncado. Este libro no se puede
          confiar tal cual hasta resolverlo (contacta con soporte técnico).
        </div>
      )}

      {sinAsiento.length > 0 && (
        <div className="bg-red-50 border border-red-200 text-red-700 text-sm rounded-sm px-3 py-2 mb-4">
          {sinAsiento.length} documento(s) sin asiento en el libro: {sinAsiento.slice(0, 5).map((d) => d.nombre).join(', ')}
          {sinAsiento.length > 5 ? '…' : ''}. Ábrelos y guárdalos de nuevo para contabilizarlos.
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

      <div className="flex items-center gap-2 mb-4 flex-wrap">
        <div className="relative flex-1 max-w-xs">
          <Search size={14} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-gray-400" />
          <input
            value={busqueda}
            onChange={(e) => setBusqueda(e.target.value)}
            placeholder="Buscar por concepto o cuenta"
            className="w-full border border-gray-200 rounded-sm pl-8 pr-2.5 py-1.5 text-sm focus:border-brand focus:outline-none"
          />
        </div>
        <span className="text-sm text-gray-500 ml-auto mr-2">{filtrados.length} asientos</span>
        <Select
          options={Array.from({ length: new Date().getFullYear() - PRIMER_EJERCICIO + 1 }, (_, i) => PRIMER_EJERCICIO + i).map((a) => ({
            value: String(a),
            label: `Ejercicio ${a}`,
          }))}
          value={String(anioFec)}
          onChange={(e) => {
            setAnioFec(Number(e.target.value));
            setProblemasFec(null);
          }}
          className="w-36"
        />
        <Button size="sm" variant="secondary" onClick={comprobarFec} disabled={generandoFec || isLoading}>
          <span className="flex items-center gap-1.5">
            <ShieldCheck size={14} />
            Comprobar FEC
          </span>
        </Button>
        <Button size="sm" variant="secondary" onClick={exportarFec} disabled={generandoFec || isLoading}>
          <span className="flex items-center gap-1.5">
            <FileDown size={14} />
            {generandoFec ? 'Generando...' : 'Exportar FEC'}
          </span>
        </Button>
        <BotonExportar
          nombreArchivo="libro_diario.csv"
          filas={filtrados}
          columnas={[
            { key: 'fecha', label: 'Fecha' },
            { key: 'cuenta', label: 'Cuenta', valor: (a) => etiquetaCuenta(a.cuenta) },
            { key: 'concepto', label: 'Concepto' },
            { key: 'debe', label: 'Debe', valor: (a) => a.debe.toFixed(2) },
            { key: 'haber', label: 'Haber', valor: (a) => a.haber.toFixed(2) },
          ]}
        />
      </div>

      {problemasFec && (
        <div
          className={`text-sm rounded-sm px-3 py-2 mb-4 border ${
            problemasFec.length === 0 ? 'bg-brand-light border-gray-200 text-brand' : 'bg-amber-50 border-amber-200 text-amber-800'
          }`}
        >
          <p className="font-medium">
            {problemasFec.length === 0
              ? `FEC ${anioFec}: sin problemas en las comprobaciones del formato (18 columnas, tabulador, fechas AAAAMMJJ, numeración continua por diario, escrituras cuadradas, campos obligatorios).`
              : `FEC ${anioFec}: ${problemasFec.length} problema(s).`}
          </p>
          {problemasFec.length > 0 && (
            <ul className="list-disc pl-5 mt-1 text-xs">
              {problemasFec.slice(0, 30).map((p, i) => (
                <li key={i}>
                  {p.linea != null ? `Línea ${p.linea}: ` : ''}
                  {p.mensaje}
                </li>
              ))}
              {problemasFec.length > 30 && <li>… y {problemasFec.length - 30} más.</li>}
            </ul>
          )}
          <p className="text-xs mt-1 opacity-80">
            Comprobación previa del CRM. La validación oficial es la del programa Test Compta Demat de la DGFiP: hay que
            pasarla con el fichero exportado antes de entregarlo.
          </p>
        </div>
      )}

      <KpiRow items={kpis} />

      <div className="bg-surface border border-gray-200 rounded-sm overflow-hidden">
        <Table
          cabecera="suave"
          loading={isLoading}
          data={filtrados}
          emptyMessage="Sin asientos todavía (se generan al crear facturas y gastos de Francia)"
          columns={[
            { key: 'fecha', label: 'Fecha', render: (a) => fechaVisitaCorta(a.fecha) },
            { key: 'cuenta', label: 'Cuenta', render: (a) => etiquetaCuenta(a.cuenta) },
            { key: 'concepto', label: 'Concepto' },
            { key: 'debe', label: 'Debe', render: (a) => (a.debe > 0 ? `${formatearPrecio(a.debe)}` : '—') },
            { key: 'haber', label: 'Haber', render: (a) => (a.haber > 0 ? `${formatearPrecio(a.haber)}` : '—') },
          ]}
        />
      </div>
    </div>
  );
}
