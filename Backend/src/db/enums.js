// Enumeraciones del modelo de datos (sección 5 de docs/voybus-diagramas.md).
// Valores marcados con * en el documento (Platform, GeometryStatus,
// TripEndReason, TripCancelReason y TRIP_CANCELLED en LinkEndReason) son
// propuestas del equipo aprobadas para implementarse tal cual.
// Este módulo es la única fuente de valores: lo usan migraciones y modelos.

export const ROLE = ['PASSENGER', 'DRIVER', 'ADMIN'];
export const AUTH_PROVIDER = ['EMAIL', 'PHONE', 'GOOGLE'];
export const ACCOUNT_STATUS = ['ACTIVE', 'DISABLED'];
export const THEME = ['LIGHT', 'DARK', 'AUTO'];
export const TOKEN_TYPE = [
  'EMAIL_VERIFICATION',
  'PHONE_VERIFICATION',
  'PASSWORD_RESET',
  'EMAIL_CHANGE',
  'ACCOUNT_ACTIVATION',
];
export const CHANNEL = ['EMAIL', 'SMS'];
export const PLATFORM = ['ANDROID', 'IOS'];
export const LINE_STATUS = ['ACTIVE', 'SUSPENDED', 'INACTIVE'];
export const DIRECTION = ['OUTBOUND', 'INBOUND'];
export const GEOMETRY_STATUS = ['PENDING', 'READY', 'FAILED'];
export const STOP_SECTOR = ['NORTE', 'CENTRO', 'SUR']; // sector del paradero en Antofagasta
export const VEHICLE_STATUS = [
  'OPERATIONAL',
  'OPERATIONAL_WITH_OBSERVATIONS',
  'MAINTENANCE',
  'OUT_OF_SERVICE',
];
// Estados con los que un vehículo puede salir a circular (C59, C60).
export const OPERATIONAL_STATUSES = ['OPERATIONAL', 'OPERATIONAL_WITH_OBSERVATIONS'];
export const SHIFT_STATUS = ['SCHEDULED', 'IN_PROGRESS', 'FINISHED', 'CANCELLED', 'NOT_PERFORMED'];
export const TRIP_STATUS = ['SCHEDULED', 'IN_PROGRESS', 'FINISHED', 'CANCELLED'];
export const TRIP_END_REASON = [
  'TERMINAL_REACHED',
  'EARLY_FINISH',
  'VEHICLE_OUT_OF_SERVICE',
  'AUTO_CLOSED',
];
export const TRIP_CANCEL_REASON = ['ADMIN', 'NOT_PERFORMED', 'FORCED_DEACTIVATION'];
export const PASS_STATUS = ['PENDING', 'PASSED', 'UNREGISTERED'];
export const LINK_METHOD = ['QR', 'CODE'];
export const LINK_END_REASON = ['UNLINKED', 'TRIP_FINISHED', 'TRIP_CANCELLED'];
export const REQUEST_STATUS = ['SENT', 'NEXT', 'CLOSED'];
export const CLOSE_REASON = [
  'STOP_PASSED',
  'TRIP_FINISHED',
  'TRIP_CANCELLED',
  'UNLINKED',
  'CANCELLED_BY_PASSENGER',
  'UNREGISTERED_PASS',
];
export const INCIDENT_TYPE = ['VEHICLE', 'ROUTE'];
export const SEVERITY = ['LOW', 'MEDIUM', 'HIGH'];
export const INCIDENT_STATUS = ['OPEN', 'REVIEWED', 'RESOLVED'];
export const NOTIFICATION_TYPE = [
  'STOP_NEXT',
  'TRIP_ENDED_EARLY',
  'TRIP_CANCELLED',
  'ROUTE_INCIDENT',
  'FAVORITE_LINE_SUSPENDED',
  'FAVORITE_LINE_REACTIVATED',
  'SHIFT_UPCOMING',
  'ASSIGNMENT_CHANGED',
  'GPS_LOST',
  'VEHICLE_STATUS_CHANGED',
  'SHIFT_NOT_STARTED',
  'NEW_INCIDENT',
  'VEHICLE_OUT_OF_SERVICE',
  'LOCATION_STALE',
];

// Tipos de entidad a los que puede apuntar una notificación
// (related_type + related_id, sin clave foránea polimórfica).
export const NOTIFICATION_RELATED_TYPES = ['trip', 'line', 'shift', 'vehicle', 'incident'];
