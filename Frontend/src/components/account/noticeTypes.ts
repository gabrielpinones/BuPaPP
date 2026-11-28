// Nombre y explicación, en lenguaje simple, de los tipos de aviso que recibe un pasajero.
export const NOTICE_TYPES: Record<string, { title: string; description: string }> = {
  STOP_NEXT: {
    title: 'Tu parada es la próxima',
    description: 'Te avisamos cuando tu parada es la siguiente.',
  },
  TRIP_ENDED_EARLY: {
    title: 'El viaje termina antes',
    description: 'Te avisamos si el bus termina su recorrido antes de llegar a tu parada.',
  },
  TRIP_CANCELLED: {
    title: 'Viaje cancelado',
    description: 'Te avisamos si cancelan el viaje en el que vas.',
  },
  ROUTE_INCIDENT: {
    title: 'Problemas en el recorrido',
    description: 'Te avisamos si hay un problema en el recorrido de tu bus.',
  },
  FAVORITE_LINE_SUSPENDED: {
    title: 'Línea favorita suspendida',
    description: 'Te avisamos si suspenden una de tus líneas favoritas.',
  },
  FAVORITE_LINE_REACTIVATED: {
    title: 'Línea favorita de vuelta',
    description: 'Te avisamos cuando una de tus líneas favoritas vuelve a funcionar.',
  },
};

export const UNKNOWN_NOTICE = { title: 'Otro aviso', description: 'Aviso del servicio.' };
