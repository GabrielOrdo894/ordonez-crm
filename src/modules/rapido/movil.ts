import { MessageCircle, Phone } from 'lucide-react';
import type { AccionDeslizar } from './ui';
import { urlLlamada, urlWhatsapp } from './presupuestoMovil';

// Utilidades de la app móvil que no son componentes (separadas para el fast refresh de Vite).

const AZUL_WHATSAPP = '#2f6f8f';

export function accionesContacto(telefono: string | null | undefined): {
  derecha: AccionDeslizar | null;
  izquierda: AccionDeslizar | null;
} {
  const tel = urlLlamada(telefono);
  const wa = urlWhatsapp(telefono);
  return {
    derecha: tel
      ? {
          etiqueta: 'Llamar',
          icono: Phone,
          color: '#1a5c38',
          accion: () => window.location.assign(tel),
        }
      : null,
    izquierda: wa
      ? {
          etiqueta: 'WhatsApp',
          icono: MessageCircle,
          color: AZUL_WHATSAPP,
          accion: () => window.open(wa, '_blank', 'noopener'),
        }
      : null,
  };
}

/** Retraso escalonado (40 ms) para la entrada de listas, con tope para listas largas. */
export function retraso(i: number): { animationDelay: string } {
  return { animationDelay: `${Math.min(i, 10) * 40}ms` };
}
