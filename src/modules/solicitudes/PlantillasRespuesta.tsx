import { useState } from 'react';
import { Copy, FileText } from 'lucide-react';
import { useToast } from '../../hooks/useToast';
import { Button } from '../../components/ui/Button';
import {
  detectarCasoPlantilla,
  ETIQUETA_CASO,
  plantillaRespuesta,
  type CasoPlantilla,
  type IdiomaPlantilla,
} from './textosPlantillas';
import type { Solicitud } from './types';

// Borradores preparados para fuera de zona o sin hueco (2026-12-10). Si solicitud-web marcó el
// caso en el comentario, se abre ya con esa plantilla; si no, queda plegado por si hace falta.
export function PlantillasRespuesta({ solicitud }: { solicitud: Solicitud }) {
  const toast = useToast();
  const detectado = detectarCasoPlantilla(solicitud.comentario_cliente);
  const [abierto, setAbierto] = useState(detectado !== null);
  const [caso, setCaso] = useState<CasoPlantilla>(detectado ?? 'fuera_zona');
  const [idioma, setIdioma] = useState<IdiomaPlantilla>(solicitud.idioma === 'fr' ? 'fr' : 'es');
  const texto = plantillaRespuesta(caso, idioma, solicitud.nombre);

  const copiar = (valor: string, etiqueta: string) => {
    navigator.clipboard.writeText(valor).then(
      () => toast.success(`${etiqueta} copiado`),
      () => toast.error('No se pudo copiar'),
    );
  };

  const boton = (activo: boolean) =>
    `px-2.5 py-1 rounded-sm text-xs font-semibold border ${activo ? 'bg-brand text-white border-brand' : 'bg-surface border-gray-200 text-gray-600 hover:border-brand'}`;

  if (!abierto) {
    return (
      <button onClick={() => setAbierto(true)} className="text-xs text-brand hover:underline flex items-center gap-1 self-start">
        <FileText size={12} />
        Plantillas: fuera de zona / sin hueco
      </button>
    );
  }

  return (
    <div className="bg-surface border border-gray-200 rounded-sm p-4">
      <div className="flex items-center justify-between gap-2 mb-3 flex-wrap">
        <p className="text-xs font-semibold uppercase tracking-wide text-gray-400 flex items-center gap-1.5">
          <FileText size={13} />
          Plantilla de respuesta{detectado ? ` · detectado: ${ETIQUETA_CASO[detectado].toLowerCase()}` : ''}
        </p>
        <div className="flex items-center gap-1.5 flex-wrap">
          {(Object.keys(ETIQUETA_CASO) as CasoPlantilla[]).map((c) => (
            <button key={c} className={boton(caso === c)} onClick={() => setCaso(c)}>
              {ETIQUETA_CASO[c]}
            </button>
          ))}
          <button className={boton(idioma === 'es')} onClick={() => setIdioma('es')}>
            ES
          </button>
          <button className={boton(idioma === 'fr')} onClick={() => setIdioma('fr')}>
            FR
          </button>
        </div>
      </div>
      <p className="text-xs text-gray-500 mb-1">Asunto: {texto.asunto}</p>
      <p className="text-sm text-gray-900 whitespace-pre-wrap leading-relaxed border-l-2 border-brand pl-3">{texto.cuerpo}</p>
      <div className="flex items-center gap-2 mt-3 flex-wrap">
        <Button size="sm" variant="secondary" onClick={() => copiar(texto.cuerpo, 'Mensaje')}>
          <span className="flex items-center gap-1.5">
            <Copy size={12} />
            Copiar mensaje
          </span>
        </Button>
        <Button size="sm" variant="secondary" onClick={() => copiar(texto.asunto, 'Asunto')}>
          Copiar asunto
        </Button>
        <span className="text-xs text-gray-400">Solo se copia: el CRM no envía nada.</span>
      </div>
    </div>
  );
}
