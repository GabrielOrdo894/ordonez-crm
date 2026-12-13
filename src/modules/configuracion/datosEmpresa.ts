import { Landmark, Phone } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import type { EntradaBusqueda } from './ajustesNav';

// Datos de empresa (empresa_config.datos.es / .fr): campos de la ficha de identidad de Configuración.

export type EntidadPais = {
  razon_social: string;
  nombre_titular: string;
  identificador: string;
  identificador_extra: string;
  // SIREN (9 dígitos, RCS) — solo Francia, distinto del SIRET de `identificador` (14 dígitos).
  siren: string;
  direccion: string;
  telefono: string;
  email: string;
  web: string;
  banco: string;
  iban: string;
  bic: string;
  seguro: string;
  num_attestation: string;
};

export const ENTIDAD_VACIA: EntidadPais = {
  razon_social: '',
  nombre_titular: '',
  identificador: '',
  identificador_extra: '',
  siren: '',
  direccion: '',
  telefono: '',
  email: '',
  web: '',
  banco: '',
  iban: '',
  bic: '',
  seguro: '',
  num_attestation: '',
};

export type Pais = 'fr' | 'es';
export type IdBloque = 'fr' | 'es' | 'banco' | 'contacto';
export type CampoEmpresa = {
  pais: Pais;
  clave: keyof EntidadPais;
  bloque: IdBloque;
  etiqueta: string;
  ancho?: boolean;
  opcional?: boolean;
  copiable?: boolean;
  iban?: boolean;
  ayuda?: string;
  palabras?: string;
};

export const PAIS: Record<Pais, { tag: string; nombre: string; forma: string }> = {
  fr: { tag: 'FR', nombre: 'Francia', forma: 'EURL' },
  es: { tag: 'ES', nombre: 'España', forma: 'autónomo' },
};

export const BLOQUES: Record<IdBloque, { titulo: string; sub?: string; icon?: LucideIcon; saleEn: string }> = {
  fr: { titulo: 'Francia', sub: 'EURL', saleEn: 'devis, factures y documentos de la société' },
  es: { titulo: 'España', sub: 'autónomo', saleEn: 'presupuestos y facturas de obras en España' },
  banco: { titulo: 'Cuentas bancarias', icon: Landmark, saleEn: 'pie de las facturas y recordatorios de pago' },
  contacto: { titulo: 'Contacto', icon: Phone, saleEn: 'cabecera de presupuestos y facturas, y portada' },
};

export const CAMPOS: CampoEmpresa[] = [
  { pais: 'fr', clave: 'razon_social', bloque: 'fr', etiqueta: 'Razón social', ancho: true },
  { pais: 'fr', clave: 'nombre_titular', bloque: 'fr', etiqueta: 'Gérant', palabras: 'titular' },
  { pais: 'fr', clave: 'identificador', bloque: 'fr', etiqueta: 'SIRET', copiable: true },
  { pais: 'fr', clave: 'identificador_extra', bloque: 'fr', etiqueta: 'Nº de TVA', copiable: true, palabras: 'iva intracomunitario' },
  {
    pais: 'fr',
    clave: 'siren',
    bloque: 'fr',
    etiqueta: 'SIREN (RCS)',
    copiable: true,
    ayuda: 'El que citan los documentos societarios (décisions, PV, compte courant); distinto del SIRET.',
  },
  { pais: 'fr', clave: 'direccion', bloque: 'fr', etiqueta: 'Domicilio social', ancho: true, palabras: 'direccion hendaya' },
  { pais: 'fr', clave: 'seguro', bloque: 'fr', etiqueta: 'Seguro décennale', palabras: 'aseguradora garantie decennale' },
  { pais: 'fr', clave: 'num_attestation', bloque: 'fr', etiqueta: 'Nº de attestation', copiable: true, palabras: 'poliza seguro' },
  { pais: 'es', clave: 'razon_social', bloque: 'es', etiqueta: 'Razón social', ancho: true },
  { pais: 'es', clave: 'nombre_titular', bloque: 'es', etiqueta: 'Titular', palabras: 'autonomo' },
  { pais: 'es', clave: 'identificador', bloque: 'es', etiqueta: 'NIF', copiable: true, palabras: 'iva cif dni nie' },
  { pais: 'es', clave: 'identificador_extra', bloque: 'es', etiqueta: 'Identificador adicional', opcional: true },
  { pais: 'es', clave: 'direccion', bloque: 'es', etiqueta: 'Dirección fiscal', ancho: true, palabras: 'direccion irun' },
  { pais: 'es', clave: 'seguro', bloque: 'es', etiqueta: 'Seguro RC', palabras: 'aseguradora responsabilidad civil' },
  { pais: 'es', clave: 'num_attestation', bloque: 'es', etiqueta: 'Nº de póliza', copiable: true, palabras: 'seguro rc' },
  { pais: 'fr', clave: 'banco', bloque: 'banco', etiqueta: 'Banco' },
  { pais: 'fr', clave: 'bic', bloque: 'banco', etiqueta: 'BIC / SWIFT', copiable: true },
  { pais: 'fr', clave: 'iban', bloque: 'banco', etiqueta: 'IBAN', iban: true, ancho: true, palabras: 'cuenta bancaria' },
  { pais: 'es', clave: 'banco', bloque: 'banco', etiqueta: 'Banco' },
  { pais: 'es', clave: 'bic', bloque: 'banco', etiqueta: 'BIC / SWIFT', copiable: true },
  { pais: 'es', clave: 'iban', bloque: 'banco', etiqueta: 'IBAN', iban: true, ancho: true, palabras: 'cuenta bancaria' },
  { pais: 'fr', clave: 'telefono', bloque: 'contacto', etiqueta: 'Teléfono', copiable: true },
  { pais: 'fr', clave: 'email', bloque: 'contacto', etiqueta: 'Email', copiable: true, palabras: 'correo' },
  { pais: 'fr', clave: 'web', bloque: 'contacto', etiqueta: 'Web', opcional: true },
  { pais: 'es', clave: 'telefono', bloque: 'contacto', etiqueta: 'Teléfono', copiable: true },
  { pais: 'es', clave: 'email', bloque: 'contacto', etiqueta: 'Email', copiable: true, palabras: 'correo' },
  { pais: 'es', clave: 'web', bloque: 'contacto', etiqueta: 'Web', opcional: true },
];

export const claveDe = (c: CampoEmpresa) => `datos.${c.pais}.${c.clave}`;
export const etiquetaLarga = (c: CampoEmpresa) => `${c.etiqueta} (${PAIS[c.pais].nombre})`;

// Entradas de la búsqueda de Ajustes: cada dato de la ficha se puede buscar y resaltar.
export const BUSQUEDA_DATOS_EMPRESA: EntradaBusqueda[] = CAMPOS.map((c) => ({
  etiqueta: etiquetaLarga(c),
  seccion: 'bloque-datos',
  ajuste: claveDe(c),
  palabras: `${c.palabras ?? ''} ${c.pais === 'fr' ? 'francia eurl' : 'espana autonomo'} empresa`,
}));

export function enmascarar(iban: string) {
  const s = iban.replace(/\s/g, '');
  return s.length > 8 ? `${s.slice(0, 4)} •••• •••• •••• ${s.slice(-4)}` : iban;
}

// Nº de datos obligatorios sin rellenar (tarjeta del Centro de control).
export function contarDatosQueFaltan(es: EntidadPais, fr: EntidadPais) {
  const datos = { es, fr };
  return CAMPOS.filter((c) => !c.opcional && !(datos[c.pais][c.clave] ?? '').trim()).length;
}
