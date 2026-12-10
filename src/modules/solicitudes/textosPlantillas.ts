// Plantillas de respuesta preparadas en la ficha de una solicitud (2026-12-10): fuera de zona
// (más de 60 km de Hendaya, lo detecta solicitud-web) o sin hueco para la visita elegida. Solo se
// copian: el CRM no envía nada.

export type CasoPlantilla = 'fuera_zona' | 'sin_hueco';
export type IdiomaPlantilla = 'es' | 'fr';

// Textos que solicitud-web añade al comentario de la solicitud (_shared/visitaWeb.ts y
// reservarVisitaWeb). Si cambian allí, hay que cambiarlos aquí.
const MARCA_FUERA_ZONA = 'Fuera de zona: no se ha creado la visita';
const MARCA_SIN_HUECO = 'El hueco elegido ya estaba ocupado';

export function detectarCasoPlantilla(comentario: string | null | undefined): CasoPlantilla | null {
  if (!comentario) return null;
  if (comentario.includes(MARCA_FUERA_ZONA)) return 'fuera_zona';
  if (comentario.includes(MARCA_SIN_HUECO)) return 'sin_hueco';
  return null;
}

export const ETIQUETA_CASO: Record<CasoPlantilla, string> = {
  fuera_zona: 'Fuera de zona',
  sin_hueco: 'Sin hueco para la visita',
};

function primerNombre(nombre: string | null | undefined): string {
  return (nombre ?? '').trim().split(/\s+/)[0] ?? '';
}

export function plantillaRespuesta(
  caso: CasoPlantilla,
  idioma: IdiomaPlantilla,
  nombre: string | null | undefined,
): { asunto: string; cuerpo: string } {
  const n = primerNombre(nombre);
  if (idioma === 'fr') {
    const saludo = n ? `Bonjour ${n},` : 'Bonjour,';
    if (caso === 'fuera_zona') {
      return {
        asunto: 'Votre demande de devis',
        cuerpo: `${saludo}

Merci d'avoir contacté Reformas Ordoñez et de nous avoir confié votre projet.

Malheureusement, l'adresse que vous nous indiquez se trouve en dehors de notre zone d'intervention : nous travaillons dans un rayon d'environ 60 km autour d'Hendaye (Pays basque français et Gipuzkoa), et nous ne pourrions pas suivre votre chantier avec la qualité qu'il mérite.

Nous vous souhaitons une belle réussite pour vos travaux.

Bien cordialement,
Reformas Ordoñez`,
      };
    }
    return {
      asunto: 'Demande de visite',
      cuerpo: `${saludo}

Merci pour votre demande. Le créneau que vous aviez choisi venait malheureusement d'être réservé.

Pourriez-vous nous dire si l'une de ces dates vous conviendrait pour la visite ?
- [date et heure 1]
- [date et heure 2]
- [date et heure 3]

Bien cordialement,
Reformas Ordoñez`,
    };
  }
  const saludo = n ? `Hola ${n}:` : 'Hola:';
  if (caso === 'fuera_zona') {
    return {
      asunto: 'Su solicitud de presupuesto',
      cuerpo: `${saludo}

Gracias por contactar con Reformas Ordoñez y por pensar en nosotros para su proyecto.

Lamentablemente, la dirección que nos indica queda fuera de nuestra zona de trabajo: trabajamos en un radio de unos 60 km alrededor de Hendaya (Gipuzkoa y el País Vasco francés), y no podríamos atender la obra con la calidad y el seguimiento que merece.

Le deseamos mucha suerte con su reforma.

Un saludo,
Reformas Ordoñez`,
    };
  }
  return {
    asunto: 'Solicitud de visita',
    cuerpo: `${saludo}

Gracias por su solicitud. El hueco que eligió para la visita acababa de reservarse.

¿Le vendría bien alguna de estas opciones?
- [día y hora 1]
- [día y hora 2]
- [día y hora 3]

Un saludo,
Reformas Ordoñez`,
  };
}
