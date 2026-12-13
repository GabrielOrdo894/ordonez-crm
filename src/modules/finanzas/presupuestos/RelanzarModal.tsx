import { useMemo, useRef } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Copy, Mail, MessageCircle } from 'lucide-react';
import { supabase } from '../../../lib/supabase';
import { hoyLocalIso } from '../../../lib/fechas';
import { useToast } from '../../../hooks/useToast';
import { Modal } from '../../../components/ui/Modal';
import { Button } from '../../../components/ui/Button';
import { mensajeRelance } from './relance';
import type { Presupuesto } from './types';

// Prepara el relance de un presupuesto sin respuesta. Nada sale del CRM: el texto se copia o se abre en Gmail /
// WhatsApp para que Gabriel lo revise y lo mande él. La primera vez que se usa, queda una entrada en el registro.

type Props = { presupuesto: Presupuesto | null; autor: string; onClose: () => void };

export function RelanzarModal({ presupuesto, autor, onClose }: Props) {
  const toast = useToast();
  const queryClient = useQueryClient();
  const registrado = useRef<string | null>(null);
  const m = useMemo(
    () => (presupuesto ? mensajeRelance(presupuesto, hoyLocalIso()) : null),
    [presupuesto],
  );
  if (!presupuesto || !m) return null;
  const p = presupuesto;

  const registrar = async (via: string) => {
    if (registrado.current === p.id) return;
    registrado.current = p.id;
    const { error } = await supabase.from('presupuesto_registro').insert({
      presupuesto_id: p.id,
      fecha: hoyLocalIso(),
      tipo: 'email',
      titulo: 'Relance preparado',
      detalle: `Mensaje de seguimiento preparado desde la lista (${via}). El CRM no lo envía.`,
      autor,
    });
    if (error) {
      registrado.current = null;
      toast.error(error.message);
      return;
    }
    queryClient.invalidateQueries({ queryKey: ['presupuesto_registro', p.id] });
  };

  const copiar = async () => {
    try {
      if (typeof ClipboardItem !== 'undefined' && navigator.clipboard.write) {
        await navigator.clipboard.write([
          new ClipboardItem({
            'text/html': new Blob([m.html], { type: 'text/html' }),
            'text/plain': new Blob([m.texto], { type: 'text/plain' }),
          }),
        ]);
      } else {
        await navigator.clipboard.writeText(m.texto);
      }
      toast.success('Mensaje copiado: pégalo en el correo');
      await registrar('copiado');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'No se pudo copiar el mensaje');
    }
  };

  // Gmail abre una ventana de redacción con destinatario y asunto; el cuerpo se pega (lleva el enlace como texto
  // enlazado, cosa que una URL de redacción no permite).
  const abrirGmail = async () => {
    await copiar();
    const url = `https://mail.google.com/mail/?view=cm&fs=1&to=${encodeURIComponent(p.cliente_email ?? '')}&su=${encodeURIComponent(m.asunto)}`;
    window.open(url, '_blank', 'noopener');
  };

  const abrirWhatsapp = async () => {
    const tel = (p.cliente_tel ?? '').replace(/\D/g, '');
    window.open(`https://wa.me/${tel}?text=${encodeURIComponent(m.texto)}`, '_blank', 'noopener');
    await registrar('WhatsApp');
  };

  return (
    <Modal
      open
      onClose={onClose}
      title={`Relanzar ${p.numero ?? ''} · ${p.cliente_nombre ?? ''}`}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cerrar
          </Button>
          {p.cliente_tel && (
            <Button variant="secondary" onClick={abrirWhatsapp}>
              <span className="flex items-center gap-1.5">
                <MessageCircle size={14} /> Abrir en WhatsApp
              </span>
            </Button>
          )}
          {p.cliente_email && (
            <Button variant="secondary" onClick={abrirGmail}>
              <span className="flex items-center gap-1.5">
                <Mail size={14} /> Copiar y abrir Gmail
              </span>
            </Button>
          )}
          <Button onClick={copiar}>
            <span className="flex items-center gap-1.5">
              <Copy size={14} /> Copiar mensaje
            </span>
          </Button>
        </>
      }
    >
      <p className="text-xs text-gray-500 mb-3">
        Solo se prepara el mensaje: el CRM no envía nada. Revísalo y mándalo tú.
      </p>
      <p className="text-xs uppercase tracking-wide text-gray-400">Para</p>
      <p className="text-sm text-gray-900 mb-2">{p.cliente_email || p.cliente_tel || '—'}</p>
      <p className="text-xs uppercase tracking-wide text-gray-400">Asunto</p>
      <p className="text-sm text-gray-900 mb-2">{m.asunto}</p>
      <div
        className="border border-gray-200 rounded-sm p-3 text-sm text-gray-700 space-y-2 [&_a]:text-brand [&_a]:underline"
        dangerouslySetInnerHTML={{ __html: m.html }}
      />
    </Modal>
  );
}
