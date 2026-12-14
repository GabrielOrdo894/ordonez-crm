import type { ReactNode } from 'react';

export function Tarjeta({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <section className={`min-w-0 bg-surface border border-gray-200 rounded-sm p-4 sm:p-5 ${className}`}>{children}</section>;
}
