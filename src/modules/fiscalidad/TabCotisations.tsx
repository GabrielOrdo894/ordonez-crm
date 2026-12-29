import { useEffect, useState } from 'react';
import { hoyLocalIso } from '../../lib/fechas';
import { useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, FileText, PiggyBank, Landmark } from 'lucide-react';
import { Input } from '../../components/ui/Input';
import { Button } from '../../components/ui/Button';
import { Select } from '../../components/ui/Select';
import { InfoTooltip } from '../../components/ui/InfoTooltip';
import { useToast } from '../../hooks/useToast';
import { conAvisoDescarga } from '../../lib/conAvisoDescarga';
import { mensajeError } from '../../lib/mensajeError';
import { generarPdfDecisionRemuneracion, generarPdfResumenTNS } from '../../lib/generarPdfRemuneracion';
import { generarPdfAttestationRemuneracion } from '../../lib/generarPdfAttestationRemuneracion';
import { generarPdfCompteCourant } from '../../lib/generarPdfCompteCourant';
import { registrarDecision } from '../../lib/registroDecisiones';
import { useFiscalConfig } from './useFiscalConfig';
import { useGerantConfig } from './useGerantConfig';
import { calcularTNS } from './calculos';
import { fmt } from './format';
import { Fuente } from './Fuente';
import { Faq } from './Faq';
import { ResumenTitular } from './ResumenTitular';
import { DESGLOSE_REFERENCIA } from './desgloseReferencia';

const MESES_ES = [
  'Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio',
  'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre',
];

const ANIO_ACTUAL = new Date().getFullYear();
const ANIOS = [ANIO_ACTUAL - 1, ANIO_ACTUAL];

export function TabCotisations({ anio, onAnioChange }: { anio: number; onAnioChange: (anio: number) => void }) {
  const queryClient = useQueryClient();
  const { config, fuente } = useFiscalConfig();
  const { gerantConfig, guardar, guardando } = useGerantConfig();
  const [remuneracion, setRemuneracion] = useState(0);
  const [mesResumen, setMesResumen] = useState(new Date().getMonth() + 1);
  const [generandoDecision, setGenerandoDecision] = useState(false);
  const [generandoResumen, setGenerandoResumen] = useState(false);
  const [generandoAttestation, setGenerandoAttestation] = useState(false);
  const [tipoCC, setTipoCC] = useState<'aportacion' | 'devolucion'>('aportacion');
  const [importeCC, setImporteCC] = useState(0);
  const [fechaCC, setFechaCC] = useState(() => hoyLocalIso());
  const [generandoCC, setGenerandoCC] = useState(false);
  const toast = useToast();

  useEffect(() => {
    if (gerantConfig) setRemuneracion(gerantConfig.remuneracion_anual);
  }, [gerantConfig]);

  const tns = calcularTNS(remuneracion, config);
  const pass = config('pass', 48060);

  const handleDecision = async () => {
    setGenerandoDecision(true);
    try {
      await conAvisoDescarga(() => generarPdfDecisionRemuneracion(anio, remuneracion, gerantConfig?.capital_social ?? 1000), toast);
      try {
        await registrarDecision({ tipo: 'remuneracion', titulo: `Rémunération du gérant — exercice ${anio}`, anio_ejercicio: anio });
        queryClient.invalidateQueries({ queryKey: ['decisiones_societarias'] });
      } catch (err) {
        toast.warning(`El documento se generó, pero no se pudo registrar en el "Registre des décisions": ${mensajeError(err)}`);
      }
    } catch (err) {
      toast.error(mensajeError(err, 'No se pudo generar el documento'));
    } finally {
      setGenerandoDecision(false);
    }
  };

  const handleResumenMensual = async () => {
    setGenerandoResumen(true);
    try {
      await conAvisoDescarga(() => generarPdfResumenTNS(anio, mesResumen, remuneracion, config), toast);
    } catch (err) {
      toast.error(mensajeError(err, 'No se pudo generar el documento'));
    } finally {
      setGenerandoResumen(false);
    }
  };

  const handleAttestation = async () => {
    setGenerandoAttestation(true);
    try {
      await conAvisoDescarga(() => generarPdfAttestationRemuneracion(anio, remuneracion, config), toast);
    } catch (err) {
      toast.error(mensajeError(err, 'No se pudo generar el documento'));
    } finally {
      setGenerandoAttestation(false);
    }
  };

  const handleCompteCourant = async () => {
    setGenerandoCC(true);
    try {
      await conAvisoDescarga(() => generarPdfCompteCourant({ tipo: tipoCC, importe: importeCC, fecha: fechaCC }), toast);
      try {
        await registrarDecision({
          tipo: `compte_courant_${tipoCC}`,
          titulo: `Compte courant d'associé — ${tipoCC === 'aportacion' ? 'apport' : 'remboursement'} de ${fmt(importeCC)}`,
          anio_ejercicio: new Date(fechaCC).getFullYear(),
        });
        queryClient.invalidateQueries({ queryKey: ['decisiones_societarias'] });
      } catch (err) {
        toast.warning(`El documento se generó, pero no se pudo registrar en el "Registre des décisions": ${mensajeError(err)}`);
      }
    } catch (err) {
      toast.error(mensajeError(err, 'No se pudo generar el documento'));
    } finally {
      setGenerandoCC(false);
    }
  };

  return (
    <div className="flex flex-col gap-4">
      <ResumenTitular icono={PiggyBank}>
        Con la rémunération actual de <strong className="text-brand">{fmt(remuneracion)}</strong>/año, el gérant paga{' '}
        <strong className="text-brand">{fmt(tns.total)}</strong> de cotisations TNS al año ({fmt(tns.mensual)}/mes).
      </ResumenTitular>
      <div className="flex items-center justify-between text-xs text-gray-400 -mt-2 px-1">
        <span>Por qué la assiette no es igual a la rémunération: preguntas frecuentes al final de la página.</span>
        <Fuente url={fuente('tns_abattement')} />
      </div>

      {anio === 2026 && (
        <div className="bg-amber-50 border border-amber-300 rounded-sm px-3 py-2 text-xs text-amber-800">
          Primer año: la URSSAF ha cobrado solo el mínimo (1 238 €, sin contar recargos), como si los ingresos fueran 0 €. En 2027
          hará la régularisation sobre la rémunération real de 2026: habrá que pagar la diferencia.
        </div>
      )}

      <div className="bg-surface border border-gray-200 rounded-sm p-4">
        <p className="text-sm font-semibold text-gray-900 flex items-center gap-1.5 mb-3">
          <PiggyBank size={14} className="text-brand" /> Simulador — rémunération del gérant
        </p>
        <div className="flex items-end gap-2 flex-wrap">
          <Input
            label="Rémunération anual"
            type="number"
            min={0}
            value={remuneracion}
            onChange={(e) => setRemuneracion(Number(e.target.value))}
            className="w-48"
          />
          <Button onClick={() => guardar({ remuneracion_anual: remuneracion })} disabled={guardando}>
            {guardando ? 'Guardando...' : 'Guardar'}
          </Button>
        </div>

        {remuneracion === 0 && (
          <div className="mt-3 bg-amber-50 border border-amber-300 rounded-sm px-3 py-2 flex items-center gap-2 text-xs text-amber-800">
            <AlertTriangle size={14} className="shrink-0" />
            Aunque el gérant no se remunere hay cotisations mínimas (retraite base, invalidité-décès) a pagar.
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mt-4">
          <div>
            <p className="text-xs text-gray-400">Assiette (con abatimiento)</p>
            <p className="text-lg font-semibold text-gray-900">{fmt(tns.assiette)}</p>
          </div>
          <div>
            <p className="text-xs text-gray-400">Cotisations anuales</p>
            <p className="text-lg font-semibold text-brand">{fmt(tns.total)}</p>
          </div>
          <div>
            <p className="text-xs text-gray-400">Cotisations mensuales</p>
            <p className="text-lg font-semibold text-gray-900">{fmt(tns.mensual)}</p>
          </div>
        </div>
        <p className="text-xs text-gray-400 mt-3">
          Cálculo: assiette = (rémunération neta {fmt(remuneracion)} + sus cotisations) ×{' '}
          {((1 - config('tns_abattement', 0.26)) * 100).toFixed(0)}% ={' '}
          {fmt(tns.assiette)}. Sobre esa assiette se aplica el baremo de la URSSAF de 2026 línea a línea (maladie{' '}
          {fmt(tns.desglose.maladie)}, IJ {fmt(tns.desglose.indemnites)}, retraite de base {fmt(tns.desglose.retraiteBase)},
          complémentaire {fmt(tns.desglose.retraiteComplementaire)}, invalidité-décès {fmt(tns.desglose.invaliditeDeces)},
          CSG-CRDS {fmt(tns.desglose.csgCrds)}, formation {fmt(tns.desglose.formation)}) = {fmt(tns.total)}, un{' '}
          {(tns.tauxEfectivo * 100).toFixed(1).replace('.', ',')} % de la assiette. Es una estimación del año completo: los
          dos primeros años la URSSAF cobra primero sobre una base fija (unos 3.500 € al año) y regulariza la diferencia
          tras la declaración de la renta.
        </p>
      </div>

      <div className="bg-surface border border-gray-200 rounded-sm p-4">
        <p className="text-sm font-semibold text-gray-900 flex items-center gap-1.5 mb-3">
          <FileText size={14} className="text-brand" /> Documentos del gérant
          <InfoTooltip>
            Como gérant majoritaire TNS, Mario no genera un bulletin de paie legal (no está sujeto al Code du
            travail) — estos dos documentos son el registro real que sí hace falta: el acta que fija la rémunération
            y un justificante interno mensual.
          </InfoTooltip>
        </p>
        <div className="flex flex-col sm:flex-row gap-3">
          <div className="flex-1 flex items-end gap-2 flex-wrap">
            <Select
              label="Año"
              options={ANIOS.map((a) => ({ value: String(a), label: String(a) }))}
              value={String(anio)}
              onChange={(e) => onAnioChange(Number(e.target.value))}
              className="w-24"
            />
            <Button onClick={handleDecision} disabled={generandoDecision || remuneracion === 0}>
              {generandoDecision ? 'Generando...' : `Décision de rémunération ${anio} (PDF)`}
            </Button>
          </div>
          <div className="flex-1 flex items-end gap-2 flex-wrap">
            <Select
              label="Mes"
              options={MESES_ES.map((m, i) => ({ value: String(i + 1), label: m }))}
              value={String(mesResumen)}
              onChange={(e) => setMesResumen(Number(e.target.value))}
              className="w-36"
            />
            <Button onClick={handleResumenMensual} disabled={generandoResumen || remuneracion === 0}>
              {generandoResumen ? 'Generando...' : `Resumen mensual ${anio} (PDF)`}
            </Button>
          </div>
        </div>
        <div className="mt-3 pt-3 border-t border-gray-100">
          <p className="text-xs text-gray-500 mb-2">
            Certificado de ingresos anuales — para bancos, alquileres o cualquier trámite que pida justificar cuánto ganas.
          </p>
          <Button variant="secondary" onClick={handleAttestation} disabled={generandoAttestation || remuneracion === 0}>
            {generandoAttestation ? 'Generando...' : `Attestation de rémunération ${anio} (PDF)`}
          </Button>
        </div>
        {remuneracion === 0 && (
          <p className="text-xs text-gray-400 mt-2">Configura una rémunération mayor que 0 € arriba para poder generarlos.</p>
        )}
      </div>

      <div className="bg-surface border border-gray-200 rounded-sm p-4">
        <p className="text-sm font-semibold text-gray-900 flex items-center gap-1.5 mb-3">
          <Landmark size={14} className="text-brand" /> Compte courant d'associé
          <InfoTooltip>
            Plantilla reutilizable para cuando prestes dinero personal a la société (aportación) o la société te lo
            devuelva (devolución) — sin intereses, remboursement libre según tesorería. Genera el PDF con la fecha e
            importe de ese movimiento y queda anotado en el "Registre des décisions" (Fiscalidad → Documentos).
          </InfoTooltip>
        </p>
        <div className="flex items-end gap-2 flex-wrap">
          <Select
            label="Tipo de movimiento"
            options={[
              { value: 'aportacion', label: 'Aportación (yo presto a la société)' },
              { value: 'devolucion', label: 'Devolución (la société me devuelve)' },
            ]}
            value={tipoCC}
            onChange={(e) => setTipoCC(e.target.value as 'aportacion' | 'devolucion')}
            className="w-72"
          />
          <Input
            label="Importe"
            type="number"
            min={0}
            value={importeCC}
            onChange={(e) => setImporteCC(Number(e.target.value))}
            className="w-32"
          />
          <Input label="Fecha" type="date" value={fechaCC} onChange={(e) => setFechaCC(e.target.value)} className="w-40" />
          <Button onClick={handleCompteCourant} disabled={generandoCC || importeCC <= 0}>
            {generandoCC ? 'Generando...' : 'Generar convención (PDF)'}
          </Button>
        </div>
      </div>

      <div className="bg-surface border border-gray-200 rounded-sm p-4">
        <p className="text-xs font-semibold uppercase tracking-widest text-gray-400 border-b border-gray-200 pb-2 mb-3">
          Desglose por cotisation (tasas de referencia, orientativas)
        </p>
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-sm min-w-[560px]">
            <thead>
              <tr className="text-xs text-gray-400">
                <th className="text-left py-1 font-medium">Cotisation</th>
                <th className="text-left py-1 font-medium">Qué cubre</th>
                <th className="text-right py-1 font-medium">Taux</th>
              </tr>
            </thead>
            <tbody>
              {DESGLOSE_REFERENCIA.map((d) => (
                <tr key={d.concepto} className="border-t border-gray-100">
                  <td className="py-1.5 text-gray-900 font-medium whitespace-nowrap">{d.concepto}</td>
                  <td className="py-1.5 text-gray-500">{d.cubre}</td>
                  <td className="py-1.5 text-right text-gray-500 whitespace-nowrap">{d.taux}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <Faq
        items={[
          {
            q: '¿Qué es un "gérant TNS"?',
            a: 'TNS son las siglas de Travailleur Non Salarié (trabajador no asalariado). Mario, como gérant majoritaire (socio único con más del 50% del capital) de una EURL, no tiene un contrato laboral como un empleado — se paga a sí mismo una rémunération, y por ello cotiza al régimen de la Sécurité Sociale des Indépendants (SSI) en vez de al régimen general de asalariados. Las reglas de cálculo de sus cotizaciones son distintas de las de un empleado normal, y es justo lo que simula esta pestaña.',
          },
          {
            q: '¿Por qué no hay un "bulletin de paie" para el gérant, y qué son los 2 documentos de arriba?',
            a: 'Un bulletin de paie es un documento del Code du travail francés, obligatorio para quien tiene un contrat de travail — y un gérant majoritaire TNS no lo tiene, cotiza vía la SSI como se explica arriba, no como asalariado. No hay obligación legal de emitirlo. Lo que sí existe: la "Décision de rémunération" es el acta real que fija formalmente cuánto se paga el gérant cada ejercicio (respaldo societario de las cifras de este simulador), y el "Resumen mensual" es un justificante interno de archivo, útil para llevar la cuenta, pero que no sustituye ni pretende ser un bulletin de paie legal. Si en algún momento Reformas Ordoñez contrata personal asalariado real, ahí sí haría falta nómina legal con DSN mensual — un trámite regulado que no cubre este generador.',
          },
          {
            q: '¿Por qué la assiette es menor que la rémunération? Ejemplo con números',
            a: 'Desde la reforma de la assiette sociale de los independientes (LFSS 2024, aplicada a los revenus desde 2025), las cotisations TNS se calculan sobre una "assiette única": se parte del revenu BRUTO — la rémunération más las propias cotisations obligatorias — y se le resta un abattement del 26 %, acotado entre el 1,76 % y el 130 % del PASS. Como las cotisations forman parte de su propia base, pesan más de lo que parecería: con una rémunération neta de 20.000 €/año, las cotisations salen en torno a 8.440 € (assiette ≈ 21.050 €); con 40.000 €/año, unos 18.870 € (assiette ≈ 43.570 €). Son estimaciones con el baremo URSSAF de 2026 línea a línea (el de la pregunta «¿Cómo se calculan las cotisations?»): el importe exacto lo fija la URSSAF (conviene contrastarlo con su simulador).',

          },
          {
            q: '¿Qué es el PASS y por qué importa aquí?',
            a: `El PASS (Plafond Annuel de la Sécurité Sociale) es una cifra de referencia que fija el Estado francés cada año y que se usa como tope o base de cálculo en muchas prestaciones y cotizaciones sociales. Aquí se usa solo para saber a partir de qué rémunération deja de aplicarse el abatimiento del 26%: el 130% del PASS configurado (${fmt(pass)}) son ${fmt(pass * 1.3)}. El valor usado (configurable en fiscal_config, clave pass, una fila por año) es el PASS 2026 oficial (decreto Journal Officiel 23/12/2025).`,
          },
          {
            q: '¿Por qué hay cotisations aunque no me pague nada (rémunération = 0)?',
            a: 'La Sécurité Sociale des Indépendants exige unas cotisations mínimas (sobre todo retraite de base e invalidité-décès) incluso con rémunération de 0 €, para garantizar al gérant una cobertura social mínima (que le cuenten trimestres de jubilación, por ejemplo) aunque no se pague ningún salario ese año. Para un artisan o commerçant son del orden de 1.250-1.300 € al año (retraite de base unos 967 €, indemnités journalières unos 96 €, invalidité-décès unos 72 € y la formation professionnelle), prorrateados el primer ejercicio — cifras de la tabla de la URSSAF de 2026, a contrastar en urssaf.fr. Con rémunération 0 este simulador muestra 0 €: no calcula ese mínimo, solo avisa de que existe.',
          },
          {
            q: '¿Cómo se calculan las cotisations? ¿Qué tipo sale?',
            a: 'Con el baremo de la URSSAF de 2026 para artisans y commerçants, línea a línea sobre la assiette: maladie progresiva (0 % por debajo del 20 % del PASS, hasta 8,5 %), IJ 0,5 %, retraite de base 17,87 % hasta el PASS, complémentaire 8,1 %, invalidité-décès 1,3 %, CSG-CRDS 9,7 % y la formation (139 €). Para una rémunération de 24.000 € netos al año salen unos 10.500 €: el 41 % de la assiette, el 44 % del neto. Hasta el 2026-10-09 se usaba un 45 % fijo sobre la assiette, que daba unos 980 € de más. Los tipos son los de 2026; habrá que revisarlos cuando la URSSAF publique los de 2027.',
          },
          {
            q: '¿Qué es la "régularisation" del primer año?',
            a: 'La URSSAF no conoce aún los ingresos reales del gérant, así que cobra unas cotisations "provisionales" mínimas, como si los ingresos fueran 0 €: 1 238 € en 2026 y 1 319 € en 2027 (cuenta de la URSSAF, 29/12/2026). Un año después (en 2027, sobre los ingresos reales de 2026), hace la "régularisation": compara lo que se pagó de forma provisional con lo que realmente correspondía según la rémunération real, y cobra la diferencia (o la devuelve si se pagó de más). Es importante reservar tesorería para esa posible regularización.',
          },
          {
            q: '¿Qué pasa si subo mucho la rémunération, por encima del PASS?',
            a: 'A partir del 130% del PASS (61.230 € con el valor por defecto de 2026), la fracción de rémunération que supera ese umbral deja de tener el abatimiento del 26% — se cotiza sobre el 100% de esa parte en vez de sobre el 74%. Por eso, a partir de ese punto, la assiette (y las cotisations) crecen más rápido que antes en proporción a la rémunération. Prueba a subir la rémunération por encima de 61.230 € en el simulador de arriba para ver el efecto.',
          },
        ]}
      />
    </div>
  );
}
