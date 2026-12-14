import { useState } from 'react';
import { Navigate, useLocation, useNavigate, useParams } from 'react-router-dom';
import { AlertTriangle } from 'lucide-react';
import { InfoTooltip } from '../../components/ui/InfoTooltip';
import { useFiscalConfig } from './useFiscalConfig';
import { useCalendarioFiscalAutomatico } from './useCalendarioFiscal';
import { EstadoFiscalidadProvider } from './EstadoFiscalidadProvider';
import { useTemaFiscalidad } from './useTemaFiscalidad';
import { useResumenFiscal } from './useResumenFiscal';
import { BotonTema } from './base/BotonTema';
import { PestanaInicio } from './base/PestanaInicio';
import { PestanaTva } from './base/PestanaTva';
import { PestanaResultado } from './base/PestanaResultado';
import { PestanaSueldo } from './base/PestanaSueldo';
import { PestanaApartar } from './base/PestanaApartar';
import { PestanaRenta } from './base/PestanaRenta';
import { PestanaCalendario } from './base/PestanaCalendario';
import { PestanaDocumentos } from './base/PestanaDocumentos';

type Pestana = 'inicio' | 'tva' | 'resultado' | 'sueldo' | 'apartar' | 'renta' | 'calendario' | 'documentos';

const PESTANAS: { id: Pestana; etiqueta: string }[] = [
  { id: 'inicio', etiqueta: 'Inicio' },
  { id: 'tva', etiqueta: 'TVA' },
  { id: 'resultado', etiqueta: 'Resultado e IS' },
  { id: 'sueldo', etiqueta: 'Sueldo y URSSAF' },
  { id: 'apartar', etiqueta: 'Apartar' },
  { id: 'renta', etiqueta: 'Renta del hogar' },
  { id: 'calendario', etiqueta: 'Calendario' },
  { id: 'documentos', etiqueta: 'Documentos' },
];

// Pestañas anteriores al diseño «Base» (2026-12-14) → pestaña nueva (+ herramienta con ?ver=), para no
// romper enlaces guardados, la campana ni otras pantallas.
const ANTIGUAS: Record<string, string> = {
  dashboard: 'inicio',
  is: 'resultado',
  inmovilizado: 'resultado?ver=inmovilizado',
  cierre: 'resultado?ver=cierre',
  liasse: 'resultado?ver=liasse',
  cotisations: 'sueldo?ver=cotisations',
  salario: 'sueldo?ver=salario',
  simulador: 'sueldo?ver=simulador',
};

export default function FiscalidadPage() {
  const { tab } = useParams<{ tab: string }>();
  const { search } = useLocation();
  if (tab && ANTIGUAS[tab]) return <Navigate to={`/fiscalidad/${ANTIGUAS[tab]}`} replace />;
  if (!PESTANAS.some((p) => p.id === tab)) return <Navigate to={`/fiscalidad/inicio${search}`} replace />;
  return (
    <EstadoFiscalidadProvider>
      <Fiscalidad pestana={tab as Pestana} />
    </EstadoFiscalidadProvider>
  );
}

function Fiscalidad({ pestana }: { pestana: Pestana }) {
  const navigate = useNavigate();
  const { tema, alternar } = useTemaFiscalidad();
  // El ejercicio elegido en las herramientas (IS, inmovilizado, liasse, cotisations…) se recuerda al
  // moverse entre pestañas.
  const [anioFiscal, setAnioFiscal] = useState(new Date().getFullYear());
  // Calendario del año (y desde diciembre el del siguiente) e importes estimados, al abrir Fiscalidad.
  useCalendarioFiscalAutomatico();
  const { anioSinBaremos, anioBaremos } = useFiscalConfig();
  const r = useResumenFiscal();

  return (
    <div className={`fisc-raiz fisc-${tema} -m-3 sm:-m-6 p-3 sm:p-6 min-h-full`}>
      <div className="flex items-center justify-between gap-3 mb-4">
        <h1 className="text-xl font-bold text-gray-900 flex items-center gap-1.5">
          Fiscalidad
          <InfoTooltip>
            TVA, resultado e Impôt sur les Sociétés, sueldo del gérant y sus cotisations URSSAF, lo que hay que apartar, la renta del hogar, el calendario de échéances y los
            documentos de la EURL Reformas Ordoñez. Datos del libro diario, de la configuración fiscal y de las décisions del CRM.
          </InfoTooltip>
        </h1>
        <BotonTema tema={tema} onAlternar={alternar} />
      </div>

      {anioSinBaremos && (
        <div className="mb-4 bg-amber-50 border border-amber-300 rounded-sm px-3 py-2 flex items-start gap-2 text-xs text-amber-800">
          <AlertTriangle size={14} className="shrink-0 mt-0.5" />
          <span>
            Faltan los baremos de {anioSinBaremos} en fiscal_config (PASS, tramos de IS e IR, tipos TNS…). Mientras no se carguen, los cálculos de {anioSinBaremos} usan los de{' '}
            {anioBaremos}: no son fiables hasta actualizarlos.
          </span>
        </div>
      )}

      <div className="sticky top-0 z-10 -mx-3 sm:mx-0 px-3 sm:px-0 py-2 mb-3 bg-app">
        <div role="tablist" aria-label="Secciones de Fiscalidad" className="flex gap-1.5 overflow-x-auto fisc-sin-barra">
          {PESTANAS.map((p) => (
            <button
              key={p.id}
              type="button"
              role="tab"
              aria-selected={p.id === pestana}
              onClick={() => navigate(`/fiscalidad/${p.id}`)}
              className={`shrink-0 px-3.5 py-2 min-h-[40px] rounded-full text-sm border transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand ${
                p.id === pestana ? 'bg-brand text-white border-brand font-medium' : 'bg-surface text-gray-700 border-gray-200 hover:border-brand'
              }`}
            >
              {p.etiqueta}
            </button>
          ))}
        </div>
      </div>

      <div key={pestana} role="tabpanel" aria-label={PESTANAS.find((p) => p.id === pestana)?.etiqueta} className="fisc-sube">
        {pestana === 'inicio' && <PestanaInicio r={r} />}
        {pestana === 'tva' && <PestanaTva r={r} />}
        {pestana === 'resultado' && <PestanaResultado r={r} anio={anioFiscal} onAnio={setAnioFiscal} />}
        {pestana === 'sueldo' && <PestanaSueldo r={r} anio={anioFiscal} onAnio={setAnioFiscal} />}
        {pestana === 'apartar' && <PestanaApartar r={r} />}
        {pestana === 'renta' && <PestanaRenta r={r} />}
        {pestana === 'calendario' && <PestanaCalendario r={r} />}
        {pestana === 'documentos' && <PestanaDocumentos r={r} />}
      </div>

      <p className="text-xs text-gray-600 mt-6">
        Datos reales del CRM (libro de asientos, cobros, décisions y configuración). Lo marcado como «ejemplo» no está en el CRM, se puede cambiar y se guarda en este navegador; el
        sueldo y los demás datos se comparten entre pestañas. Herramienta de estimación interna: no sustituye al expert-comptable.
      </p>
    </div>
  );
}
