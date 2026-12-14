import type { ReactNode } from 'react';

export function QueHacer({ children, mal = false }: { children: ReactNode; mal?: boolean }) {
  return (
    <div className={`rounded-sm px-3.5 py-3 mt-4 text-sm text-gray-900 ${mal ? 'bg-[rgb(var(--fisc-rojo-suave))]' : 'bg-brand-light'}`}>
      {children}
    </div>
  );
}
