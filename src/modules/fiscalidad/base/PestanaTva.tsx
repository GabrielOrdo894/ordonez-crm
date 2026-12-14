import AsistenteIvaPage from '../../contabilidad/AsistenteIvaPage';
import { formatearPrecioEntero } from '../../finanzas/lineas';
import { importeCa3Declarada } from '../calculos';
import { Faq } from '../Faq';
import { nombreMes } from '../resumenFiscal';
import type { ResumenFiscal } from '../useResumenFiscal';
import { AvisoPagoTvaComoGasto } from './AvisoPagoTvaComoGasto';
import { fechaNum } from './fechas';
import { Kpis, type Kpi } from './Kpis';
import { QueHacer } from './QueHacer';

export function PestanaTva({ r }: { r: ResumenFiscal }) {
  const mes = nombreMes(r.ca3.mesISO).toLowerCase();
  // Las dos últimas CA3 declaradas antes de la que toca ahora, con lo que se declaró.
  const anteriores: Kpi[] = (r.ca3.declaraciones ?? [])
    .filter((d) => d.declarado && d.mes < r.ca3.mesISO)
    .sort((a, b) => b.mes.localeCompare(a.mes))
    .slice(0, 2)
    .reverse()
    .map((d) => ({
      etiqueta: nombreMes(d.mes),
      valor: formatearPrecioEntero(importeCa3Declarada(d.datos) ?? 0),
      nota: `declarada${d.fecha_declaracion ? ` el ${fechaNum(d.fecha_declaracion)}` : ''}`,
    }));
  return (
    <div className="flex flex-col gap-4">
      <Kpis
        items={[
          { etiqueta: `A pagar (${mes})`, valor: formatearPrecioEntero(r.ca3.aPagar), nota: r.ca3.creditoAReportar > 0 ? `crédito ${formatearPrecioEntero(r.ca3.creditoAReportar)}` : 'línea 28' },
          { etiqueta: 'Fecha límite', valor: fechaNum(r.ca3.fechaLimite), nota: `día ${Number(r.ca3.fechaLimite.slice(8, 10))}, calendario de la empresa` },
          ...anteriores,
          { etiqueta: `${nombreMes(`${r.anio}-${String(new Date().getMonth() + 1).padStart(2, '0')}`)}, de momento`, valor: formatearPrecioEntero(r.tvaMesActual), nota: `vence el ${fechaNum(r.fechaTvaMesActual)}` },
        ]}
      />
      <AvisoPagoTvaComoGasto />
      <AsistenteIvaPage />
      <QueHacer>
        <b>Qué hacer:</b> declara y paga la CA3 de {mes} en impots.gouv.fr antes del {fechaNum(r.ca3.fechaLimite)} y márcala declarada: el CRM bloquea {mes}. El pago no es un
        gasto.
      </QueHacer>
      <Faq
        items={[
          {
            q: '¿Qué son las líneas A1 y A3?',
            a: 'Son las casillas del formulario oficial CA3. A1 ("Ventes, prestations de services") es la base sin IVA de todo lo que has facturado ese mes. A3 ("Achats de prestations de services intracommunautaires") recoge compras a proveedores de otros países de la UE con autoliquidación de IVA — en el caso de Reformas Ordoñez normalmente estará a 0 salvo que compres servicios a un proveedor francés/europeo fuera de España con ese régimen especial.',
          },
          {
            q: '¿Qué es el "crédit reporté" (línea 22)?',
            a: 'Si en un mes la TVA déductible supera a la collectée, el excedente no se pierde: se "arrastra" (reporte) al mes siguiente como crédito a tu favor, reduciendo lo que tengas que pagar entonces. Este campo te deja introducir manualmente ese crédito heredado del mes anterior si no coincide con lo que calcula el CRM automáticamente.',
          },
          {
            q: '¿Los tres tipos de TVA (10%, 20%, 5,5%) cuándo se aplican?',
            a: 'El 10% se aplica a la rénovation de viviendas de más de 2 años de antigüedad (el caso más habitual en la actividad de Reformas Ordoñez), siempre que el cliente firme una "attestation" confirmando la antigüedad. El 20% es el tipo general, para obra nueva o cuando no aplica ningún tipo reducido. El 5,5% es para obras de rénovation énergétique (aislamiento, calderas eficientes, etc.) que cumplan los requisitos específicos. Se elige por factura, no por cliente ni por mes.',
          },
          {
            q: '¿Qué pasa si declaro tarde una CA3?',
            a: 'La DGFiP aplica un recargo (majoration) del 10% sobre el importe de TVA a pagar, que puede subir si el retraso es largo o se repite. Por eso conviene marcar cada CA3 en el "Calendario fiscal" en cuanto se declara, y vigilar el badge "Urgente" que aparece cuando quedan menos de 7 días.',
          },
        ]}
      />
    </div>
  );
}
