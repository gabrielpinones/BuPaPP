// Reglas de los avisos del admin. Sin imports de valor: corren en node --test.

export type AdminNoticeTarget =
  | { section: 'incidents'; incidentId: number }
  | { section: 'vehicles' }
  | { section: 'shifts' }
  | { trip: number }
  | null;

export type AdminNoticeFilter = 'all' | 'unread';

export const ADMIN_NOTICE_FILTERS: { key: AdminNoticeFilter; label: string }[] = [
  { key: 'all', label: 'Todos' },
  { key: 'unread', label: 'Sin leer' },
];

const TITLES: Record<string, string> = {
  NEW_INCIDENT: 'Nueva incidencia',
  VEHICLE_OUT_OF_SERVICE: 'Vehículo fuera de servicio',
  LOCATION_STALE: 'Ubicación atrasada',
  SHIFT_NOT_STARTED: 'Turno sin iniciar',
};

export function adminNoticeTitle(type: string): string {
  return Object.hasOwn(TITLES, type) ? TITLES[type] : 'Aviso';
}

function positiveInt(value: unknown): number | null {
  return typeof value === 'number' && Number.isInteger(value) && value > 0 ? value : null;
}

function payloadIncidentId(payload: unknown): number | null {
  if (typeof payload !== 'object' || payload === null) return null;
  return positiveInt((payload as Record<string, unknown>).incidentId);
}

export function adminNoticeTarget(n: {
  relatedType: string | null;
  relatedId: number | null;
  payload?: unknown;
}): AdminNoticeTarget {
  switch (n.relatedType) {
    case 'incident': {
      const incidentId = positiveInt(n.relatedId) ?? payloadIncidentId(n.payload);
      return incidentId === null ? null : { section: 'incidents', incidentId };
    }
    case 'vehicle':
      return { section: 'vehicles' };
    case 'shift':
      return { section: 'shifts' };
    case 'trip': {
      const trip = positiveInt(n.relatedId);
      return trip === null ? null : { trip };
    }
    default:
      return null;
  }
}

export function unreadCountText(count: number): string {
  return count <= 0 ? 'Sin avisos nuevos' : `${count} sin leer`;
}

export function noticeAccessibilityLabel(
  n: { type: string; message: string; readAt: string | null },
  relativeTime: string,
): string {
  const unread = n.readAt === null ? 'Sin leer. ' : '';
  const message = n.message.endsWith('.') ? n.message : `${n.message}.`;
  return `${unread}${adminNoticeTitle(n.type)}. ${message} ${relativeTime}`;
}
