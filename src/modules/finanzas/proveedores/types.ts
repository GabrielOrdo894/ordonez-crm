export type Proveedor = {
  id: string;
  created_at: string;
  pais: string | null;
  razon_social: string | null;
  identificador: string | null;
  identificador_extra: string | null;
  direccion: string | null;
  telefono: string | null;
  email: string | null;
  // Cuenta del PCG que se propone al elegir este proveedor en un gasto (nunca pisa una elegida a mano).
  cuenta_contable_habitual: string | null;
  // Papelera (2026-12-10): toda lectura activa filtra eliminado_en is null.
  eliminado_en?: string | null;
  eliminado_por?: string | null;
};

export type NuevoProveedor = Omit<Proveedor, 'id' | 'created_at'>;
