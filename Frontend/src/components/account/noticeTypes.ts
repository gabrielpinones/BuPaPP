// Nombre y explicación, en lenguaje simple, de los tipos de aviso según rol.
export const NOTICE_TYPES: Record<
  string,
  { title: string; description: string; lockedNote?: string }
> = {
  STOP_NEXT: {
    title: 'Tu parada es la próxima',
    description: 'Te avisamos cuando tu parada es la siguiente.',
    lockedNote: 'Siempre activo: es la función principal de VoyBus.',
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
    description: 'Te avisamos si hay un problema en el recorrido.',
  },
  FAVORITE_LINE_SUSPENDED: {
    title: 'Línea favorita suspendida',
    description: 'Te avisamos si suspenden una de tus líneas favoritas.',
  },
  FAVORITE_LINE_REACTIVATED: {
    title: 'Línea favorita de vuelta',
    description: 'Te avisamos cuando una de tus líneas favoritas vuelve a funcionar.',
  },
  SHIFT_UPCOMING: {
    title: 'Turno por comenzar',
    description: 'Te avisamos antes de que comience tu turno y con qué vehículo sales.',
  },
  ASSIGNMENT_CHANGED: {
    title: 'Cambio en tu turno',
    description: 'Te avisamos si cambian o cancelan un turno asignado.',
  },
  GPS_LOST: {
    title: 'Sin señal de GPS',
    description: 'Te avisamos si dejamos de recibir tu ubicación durante un viaje.',
    lockedNote: 'Siempre activo: la operación necesita tu ubicación durante el viaje.',
  },
  VEHICLE_STATUS_CHANGED: {
    title: 'Estado del vehículo',
    description: 'Te avisamos si cambia el estado de tu vehículo asignado.',
    lockedNote: 'Siempre activo: necesitas saber si tu vehículo puede operar.',
  },
  SHIFT_NOT_STARTED: {
    title: 'Turno sin iniciar',
    description: 'Te avisamos si un turno todavía no comienza después de su hora.',
  },
  NEW_INCIDENT: {
    title: 'Nueva incidencia',
    description: 'Te avisamos cuando un conductor reporta una incidencia.',
  },
  VEHICLE_OUT_OF_SERVICE: {
    title: 'Vehículo fuera de servicio',
    description: 'Te avisamos si un vehículo queda fuera de servicio durante un turno.',
    lockedNote: 'Siempre activo: la operación requiere reasignar los viajes afectados.',
  },
  LOCATION_STALE: {
    title: 'Viaje sin ubicación',
    description: 'Te avisamos si un viaje deja de actualizar su ubicación.',
    lockedNote: 'Siempre activo: la operación necesita detectar viajes sin señal.',
  },
};

export const UNKNOWN_NOTICE = { title: 'Otro aviso', description: 'Aviso del servicio.' };
