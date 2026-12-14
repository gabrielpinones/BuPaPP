// Preferencias de avisos por rol (C29). La fila en `notifications` se guarda
// siempre; la preferencia solo decide si el aviso sale como push (C02).

// Tipos que puede recibir cada rol. El invitado (GUEST) recibe los del viaje
// actual y no tiene preferencias en el servidor (C30).
export const NOTIFICATION_TYPES_BY_ROLE = {
  PASSENGER: [
    'STOP_NEXT',
    'TRIP_ENDED_EARLY',
    'TRIP_CANCELLED',
    'ROUTE_INCIDENT',
    'FAVORITE_LINE_SUSPENDED',
    'FAVORITE_LINE_REACTIVATED',
  ],
  DRIVER: [
    'SHIFT_UPCOMING',
    'ASSIGNMENT_CHANGED',
    'ROUTE_INCIDENT',
    'GPS_LOST',
    'VEHICLE_STATUS_CHANGED',
  ],
  ADMIN: ['SHIFT_NOT_STARTED', 'NEW_INCIDENT', 'VEHICLE_OUT_OF_SERVICE', 'LOCATION_STALE'],
};

// C29 (propuesta del equipo): las alertas de parada y los avisos de GPS y del
// vehículo no se desactivan.
export const LOCKED_TYPES = [
  'STOP_NEXT',
  'GPS_LOST',
  'LOCATION_STALE',
  'VEHICLE_STATUS_CHANGED',
  'VEHICLE_OUT_OF_SERVICE',
];

// Tipos que el usuario puede activar o desactivar según su rol.
export function configurableTypes(role) {
  return (NOTIFICATION_TYPES_BY_ROLE[role] ?? []).filter((type) => !LOCKED_TYPES.includes(type));
}

// Tipos que el rol recibe pero no puede desactivar.
export function lockedTypes(role) {
  return (NOTIFICATION_TYPES_BY_ROLE[role] ?? []).filter((type) => LOCKED_TYPES.includes(type));
}

// ¿Este aviso sale como push? Los bloqueados siempre; el resto, salvo que la
// preferencia del tipo sea explícitamente `false`. Sin preferencia, activado.
export function allowsPush(type, notificationsByType = {}) {
  if (LOCKED_TYPES.includes(type)) return true;
  return notificationsByType[type] !== false;
}
