import { Textarea } from '../../../components/ui/Textarea';
import { useEffect, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { supabase } from '../../../lib/supabase';
import { registrarEvento } from '../../../lib/eventos';
import { useAuth } from '../../../hooks/useAuth';
import { useToast } from '../../../hooks/useToast';
import { Modal } from '../../../components/ui/Modal';
import { Button } from '../../../components/ui/Button';
import { cargarEntidad } from '../../../lib/pdfEmpresa';
import { calcularTotales, formatearPrecio } from '../lineas';
import { paisDesdeTipoIva, type Factura } from './types';

type RecordatorioPagoModalProps = {
  factura: Factura | null;
  onClose: () => void;
};

function primerNombre(nombreCompleto: string) {
  return nombreCompleto.trim().split(/\s+/)[0] ?? nombreCompleto;
}

type Canal = 'whatsapp' | 'email' | 'email_whatsapp';

const TEXTO_CANAL: Record<Canal, string> = {
  whatsapp: 'WhatsApp',
  email: 'email',
  email_whatsapp: 'email y WhatsApp',
};

export function RecordatorioPagoModal({ factura, onClose }: RecordatorioPagoModalProps) {
  const { user } = useAuth();
  const toast = useToast();
  const queryClient = useQueryClient();
  const nombreUsuarioActual = (user?.user_metadata?.nombre as string) || user?.email || 'Sistema';
  const [cargando, setCargando] = useState(true);
  const [mensaje, setMensaje] = useState('');
  const [asunto, setAsunto] = useState('');
  const [telefono, setTelefono] = useState('');
  const [email, setEmail] = useState('');

  useEffect(() => {
    if (!factura) return;
    setCargando(true);
    // Con catch: si fallaba cargarEntidad, el modal se quedaba en "Cargando..." para siempre.
    (async () => {
      const pais = factura.pais ?? paisDesdeTipoIva(factura.tipo_iva) ?? 'España';
      const { entidad } = await cargarEntidad(pais);
      const idioma = factura.idioma === 'Français' ? 'fr' : 'es';
      const { totalConIva } = calcularTotales(factura.lineas);
      // Formato de importe y fecha legibles para el cliente ("1 234,50 €", "12/10/2026"), no
      // "1234.50€" y "2026-10-12" (auditoría 2026-10-01).
      const pendiente = formatearPrecio(totalConIva - (factura.monto_pagado ?? 0));
      const vence = factura.fecha_vence
        ? new Date(`${factura.fecha_vence}T12:00:00`).toLocaleDateString(idioma === 'fr' ? 'fr-FR' : 'es-ES')
        : '';
      const nombre = idioma === 'fr' ? primerNombre(factura.cliente_nombre ?? '') : (factura.cliente_nombre ?? '');
      const iban = entidad.iban ?? '—';
      const contacto = [entidad.razon_social, entidad.telefono].filter(Boolean).join(' · ');

      const texto =
        idioma === 'fr'
          ? `Bonjour ${nombre}, nous vous rappelons que la facture ${factura.numero ?? ''} d'un montant de ${pendiente} est due le ${vence}.\nPaiement par virement bancaire: IBAN ${iban}.\nN'hésitez pas à nous contacter pour toute question.\n${contacto}`
          : `Estimado/a ${nombre}, le recordamos que tiene pendiente de pago la factura ${factura.numero ?? ''} por importe de ${pendiente} con vencimiento el ${vence}.\nPuede realizar el pago mediante transferencia bancaria al IBAN ${iban}.\nQuedamos a su disposición para cualquier consulta.\n${contacto}`;

      setMensaje(texto);
      setAsunto(
        idioma === 'fr'
          ? `Rappel de paiement — facture ${factura.numero ?? ''}`
          : `Recordatorio de pago — factura ${factura.numero ?? ''}`,
      );
      setTelefono((factura.cliente_tel ?? '').replace(/\D/g, ''));
      setEmail(factura.cliente_email ?? '');
      setCargando(false);
    })().catch((error: Error) => {
      setMensaje(`No se pudieron cargar los datos de la empresa: ${error.message}`);
      setCargando(false);
    });
  }, [factura]);

  if (!factura) return null;

  const { totalConIva } = calcularTotales(factura.lineas);
  const pendiente = totalConIva - (factura.monto_pagado ?? 0);

  // Recordatorio manual registrado (2026-12-10): queda en recordatorios_pago (origen 'manual') y en
  // los eventos de la factura, y recordatorio-pago-automatico no manda otro ese mismo día. Si el
  // registro falla, el mensaje se abre igual y se avisa.
  const registrar = async (canal: Canal) => {
    const { error } = await supabase.from('recordatorios_pago').insert({
      factura_id: factura.id,
      origen: 'manual',
      paso: null,
      canal,
      estado: 'enviado',
      enviado_en: new Date().toISOString(),
      email: canal === 'whatsapp' ? null : email || null,
      importe_pendiente: Math.round(pendiente * 100) / 100,
      creado_por: nombreUsuarioActual,
    });
    if (error) {
      toast.warning(`Mensaje abierto, pero no se pudo registrar el recordatorio: ${error.message}`);
      return;
    }
    await registrarEvento(
      'factura',
      factura.id,
      `Recordatorio de pago manual por ${TEXTO_CANAL[canal]} (pendiente ${formatearPrecio(pendiente)}) — ${nombreUsuarioActual}`,
    );
    queryClient.invalidateQueries({ queryKey: ['recordatorios_pago'] });
    queryClient.invalidateQueries({ queryKey: ['documento_eventos', 'factura', factura.id] });
    toast.success('Recordatorio registrado en la factura');
  };

  const abrirWhatsapp = () => {
    window.open(`https://wa.me/${telefono}?text=${encodeURIComponent(mensaje)}`, '_blank');
  };

  const abrirEmail = () => {
    window.location.href = `mailto:${email}?subject=${encodeURIComponent(asunto)}&body=${encodeURIComponent(mensaje)}`;
  };

  const enviarWhatsapp = () => {
    abrirWhatsapp();
    void registrar('whatsapp');
  };

  const enviarEmail = () => {
    abrirEmail();
    void registrar('email');
  };

  const enviarAmbos = () => {
    abrirWhatsapp();
    setTimeout(abrirEmail, 300);
    void registrar('email_whatsapp');
  };

  return (
    <Modal open={!!factura} onClose={onClose} title="Recordatorio de pago">
      {cargando ? (
        <p className="text-sm text-gray-400">Cargando...</p>
      ) : (
        <div className="flex flex-col gap-3">
          <div className="bg-gray-50 border border-gray-200 rounded-sm px-3 py-2 text-sm">
            <p className="text-gray-900 font-medium">
              {factura.numero} · {factura.cliente_nombre}
            </p>
            <p className="text-xs text-gray-500">
              Pendiente: {formatearPrecio(pendiente)} · Vence: {factura.fecha_vence ?? '—'}
            </p>
          </div>

          <div>
            <Textarea label="Mensaje" value={mensaje} onChange={(e) => setMensaje(e.target.value)} rows={7} />
          </div>

          <div className="flex gap-2 justify-end">
            <Button size="sm" variant="secondary" onClick={enviarWhatsapp} disabled={!telefono}>
              Enviar por WhatsApp
            </Button>
            <Button size="sm" variant="secondary" onClick={enviarEmail} disabled={!email}>
              Enviar por Email
            </Button>
            <Button size="sm" onClick={enviarAmbos} disabled={!telefono || !email}>
              Enviar por los dos
            </Button>
          </div>
        </div>
      )}
    </Modal>
  );
}
