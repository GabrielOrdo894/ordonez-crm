import { describe, it, expect } from 'vitest';
import { mensajeRelance } from './relance';

const base = {
  numero: 'P-2026-0140',
  titulo: 'Devis — Rénovation de salle de bain',
  cliente_nombre: 'Marie Dupont',
  idioma: 'Français',
  fecha_emision: '2026-12-01',
  fecha_validez: '2026-12-16',
  documenso_signing_url: 'https://firma.ordonezrenov.com/sign/abc',
};

describe('mensajeRelance', () => {
  it('en francés, con el enlace de firma como texto enlazado en el HTML', () => {
    const m = mensajeRelance(base, '2026-12-13');
    expect(m.asunto).toBe('Votre devis P-2026-0140 — Rénovation de salle de bain');
    expect(m.texto).toContain('Bonjour Marie Dupont,');
    expect(m.html).toContain(
      '<a href="https://firma.ordonezrenov.com/sign/abc">signer le devis</a>',
    );
    expect(m.html).not.toContain('>https://');
  });

  it('en español y caducado: ofrece versión actualizada y no pone el enlace viejo', () => {
    const m = mensajeRelance(
      { ...base, idioma: 'Español', titulo: 'Presupuesto — Reforma de baño' },
      '2026-12-20',
    );
    expect(m.asunto).toBe('Su presupuesto P-2026-0140 — Reforma de baño');
    expect(m.texto).toContain('versión actualizada');
    expect(m.texto).not.toContain('firma.ordonezrenov.com');
  });
});
