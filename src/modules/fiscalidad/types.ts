export type FiscalConfig = {
  id: string;
  clave: string;
  valor: number;
  descripcion: string | null;
  fuente: string | null;
  // Año del baremo (PASS, tramos, tipos); null en las claves de calendario, que valen para todos.
  anio: number | null;
  vigente_desde: string;
  updated_at: string;
};

export type EcheanceFiscal = {
  id: string;
  tipo:
    | 'CA3'
    | 'ACOMPTE_IS'
    | 'SOLDE_IS'
    | 'CFE'
    | 'LIASSE'
    | 'DEPOT_COMPTES'
    | 'ASAMBLEA'
    | 'COTISATIONS_TNS'
    | 'COTISATIONS_PROVISIONALES'
    | 'DECLARACION_IR_GERANT'
    | 'OTRO';
  titulo: string;
  fecha_limite: string;
  organismo: string | null;
  url_oficial: string | null;
  // Siempre una estimación (CA3 desde el libro o lo declarado, acomptes y solde de IS, CFE, cotisations).
  importe_estimado: number | null;
  completada: boolean;
  completada_at: string | null;
  notas: string | null;
  // Cuándo salió el email de aviso de avisos-fiscales (una sola vez por échéance).
  aviso_enviado_en: string | null;
};

export type NuevaEcheance = Omit<EcheanceFiscal, 'id' | 'completada' | 'completada_at' | 'aviso_enviado_en'>;

export type GerantConfig = {
  id: number;
  remuneracion_anual: number;
  // Primer mes en que se cobra la rémunération (null = desde el inicio del ejercicio).
  remuneracion_desde: string | null;
  capital_social: number;
  compte_courant_medio: number;
  casado: boolean;
  hijos_a_cargo: number;
  ingresos_conyuge_anual: number;
  indemnite_locaux_mensual: number;
  reembolso_telefono_mensual: number;
  updated_at: string;
};
