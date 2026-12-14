import { formatearPrecio } from '../../finanzas/lineas';
import { importeCa3Declarada } from '../calculos';
import { nombreMes } from '../resumenFiscal';
import { TabDocumentos } from '../TabDocumentos';
import { useDecisionesSocietarias } from '../useDecisionesSocietarias';
import type { ResumenFiscal } from '../useResumenFiscal';
import { Documento } from './Documento';
import { fechaNum } from './fechas';
import { Kpis } from './Kpis';
import { Pregunta } from './Pregunta';
import { QueHacer } from './QueHacer';
import { Tarjeta } from './Tarjeta';

type Doc = { clave: string; estado: 'ok' | 'med' | 'ko'; titulo: string; detalle: string };

export function PestanaDocumentos({ r }: { r: ResumenFiscal }) {
  const { data: decisiones } = useDecisionesSocietarias();
  const docs: Doc[] = [
    ...(decisiones ?? [])
      .filter((d) => d.anio_ejercicio === r.anio)
      .map((d) => ({
        clave: d.id,
        estado: d.documento_url ? ('ok' as const) : ('med' as const),
        titulo: `Décision n.º ${d.numero} · ${d.titulo}`,
        detalle: d.documento_url ? 'PDF firmado en el CRM' : 'Registrada, falta subir el PDF firmado',
      })),
    { clave: 'casa', estado: 'ko', titulo: 'Avis de taxe foncière y facturas de luz e internet de la casa', detalle: 'No están en el CRM' },
    ...(r.ca3.declaraciones ?? [])
      .filter((d) => d.mes.startsWith(String(r.anio)) && d.declarado)
      .map((d) => ({
        clave: d.mes,
        estado: 'ok' as const,
        titulo: `CA3 de ${nombreMes(d.mes).toLowerCase()}`,
        detalle: `Declarada (${formatearPrecio(importeCa3Declarada(d.datos) ?? 0)})${d.fecha_declaracion ? ` el ${fechaNum(d.fecha_declaracion)}` : ''}`,
      })),
    ...(r.ca3.estado !== 'declarado'
      ? [{ clave: 'ca3', estado: 'med' as const, titulo: `CA3 de ${nombreMes(r.ca3.mesISO).toLowerCase()}`, detalle: `Por declarar antes del ${fechaNum(r.ca3.fechaLimite)}` }]
      : []),
    {
      clave: 'urssaf',
      estado: r.urssafPagada > 0 ? 'ok' : 'ko',
      titulo: `Avis de cotizaciones URSSAF ${r.anio}`,
      detalle: r.urssafPagada > 0 ? `Pagos en el libro (645/646): ${formatearPrecio(r.urssafPagada)}` : 'No hay ningún pago URSSAF en el libro',
    },
  ];
  const n = (e: Doc['estado']) => docs.filter((d) => d.estado === e).length;
  const faltan = n('ko');
  const medias = n('med');
  return (
    <div className="flex flex-col gap-4">
      <Kpis
        items={[
          { etiqueta: 'Firmados y en el CRM', valor: String(n('ok')), tono: 'ok' },
          { etiqueta: 'A medias', valor: String(medias) },
          { etiqueta: 'Faltan', valor: String(faltan), tono: faltan > 0 ? 'ko' : undefined },
        ]}
      />
      <Tarjeta>
        <Pregunta pregunta="¿Qué papeles faltan para que Fiscalidad sea fiable?" cifra={`${faltan} faltan, ${medias} a medias`} tono={faltan > 0 ? 'ko' : 'ok'} />
        <div className="mt-3">
          {docs.map((d) => (
            <Documento key={d.clave} estado={d.estado} titulo={d.titulo} detalle={d.detalle} />
          ))}
        </div>
        {faltan + medias > 0 && (
          <QueHacer mal>
            <b>Qué hacer:</b> sube los PDF firmados que faltan en el registro de décisions de abajo y guarda el avis de taxe foncière, las facturas de luz e internet y el avis de
            la URSSAF. Sin ellos, los gastos de casa y la URSSAF son estimaciones.
          </QueHacer>
        )}
      </Tarjeta>
      <TabDocumentos />
    </div>
  );
}
