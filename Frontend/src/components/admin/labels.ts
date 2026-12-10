export const VEHICLE_STATUS: Record<string, string> = {
  OPERATIONAL: 'Operativo',
  OPERATIONAL_WITH_OBSERVATIONS: 'Con observaciones',
  MAINTENANCE: 'En mantenimiento',
  OUT_OF_SERVICE: 'Fuera de servicio',
};

export const SHIFT_STATUS: Record<string, string> = {
  SCHEDULED: 'Programado',
  IN_PROGRESS: 'En curso',
  FINISHED: 'Finalizado',
  CANCELLED: 'Cancelado',
  NOT_PERFORMED: 'No realizado',
};

export const INCIDENT_TYPE: Record<string, string> = {
  VEHICLE: 'Vehículo',
  ROUTE: 'Recorrido',
};

export const SEVERITY: Record<string, string> = {
  LOW: 'Baja',
  MEDIUM: 'Media',
  HIGH: 'Alta',
};

export const INCIDENT_STATUS: Record<string, string> = {
  OPEN: 'Abierta',
  REVIEWED: 'Revisada',
  RESOLVED: 'Resuelta',
};

export const LINE_STATUS: Record<string, string> = {
  ACTIVE: 'Activa',
  SUSPENDED: 'Suspendida',
  INACTIVE: 'Desactivada',
};

export const hhmm = (iso: string) =>
  new Date(iso).toLocaleTimeString('es-CL', { hour: '2-digit', minute: '2-digit' });

export const dayTime = (iso: string) =>
  new Date(iso).toLocaleString('es-CL', {
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });

export const pct = (rate: number | null) =>
  rate === null ? '—' : `${Math.round(rate * 100)} %`;
