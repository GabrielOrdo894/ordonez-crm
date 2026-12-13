import { describe, expect, it } from 'vitest';
import { detectarCasoPlantilla, plantillaRespuesta } from './textosPlantillas';

describe('detectarCasoPlantilla', () => {
  it('reconoce las marcas que deja solicitud-web', () => {
    expect(detectarCasoPlantilla('Baño\nFuera de zona: no se ha creado la visita')).toBe('fuera_zona');
    expect(detectarCasoPlantilla('El hueco elegido ya estaba ocupado, hay que proponerle otro')).toBe('sin_hueco');
    expect(detectarCasoPlantilla('Quiero reformar la cocina')).toBeNull();
    expect(detectarCasoPlantilla(null)).toBeNull();
  });
});

describe('plantillaRespuesta', () => {
  it('saluda por el nombre de pila en el idioma pedido', () => {
    expect(plantillaRespuesta('fuera_zona', 'es', 'Ana García').cuerpo.startsWith('Hola Ana:')).toBe(true);
    expect(plantillaRespuesta('fuera_zona', 'fr', 'Marie Dupont').cuerpo.startsWith('Bonjour Marie,')).toBe(true);
    expect(plantillaRespuesta('sin_hueco', 'es', null).cuerpo.startsWith('Hola:')).toBe(true);
  });
  it('usa el asunto fijo de visita', () => {
    expect(plantillaRespuesta('sin_hueco', 'es', 'Ana').asunto).toBe('Solicitud de visita');
    expect(plantillaRespuesta('sin_hueco', 'fr', 'Ana').asunto).toBe('Demande de visite');
  });
});
