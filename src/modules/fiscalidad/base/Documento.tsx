import type { ReactNode } from 'react';

const COLOR = { ok: 'rgb(var(--color-brand))', med: '#c99a06', ko: 'rgb(var(--fisc-rojo))' };

// Fila de documento con su punto de estado: verde (en el CRM), ámbar (a medias), rojo (falta).
export function Documento({ estado, titulo, detalle }: { estado: 'ok' | 'med' | 'ko'; titulo: ReactNode; detalle: ReactNode }) {
  return (
    <div className="flex gap-2.5 items-start py-2 border-b border-gray-200 last:border-0">
      <span className="w-2.5 h-2.5 rounded-full mt-1.5 shrink-0" style={{ background: COLOR[estado] }} aria-label={estado === 'ok' ? 'en el CRM' : estado === 'med' ? 'a medias' : 'falta'} />
      <div className="text-sm">
        <b className="font-medium text-gray-900">{titulo}</b>
        <br />
        <small className="text-xs text-gray-600">{detalle}</small>
      </div>
    </div>
  );
}
