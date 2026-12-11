import type { AdminIncident, UnregisteredStop } from '@/services/admin/incidents';

// Reglas de incidencias del admin. Sin imports de valor: corren en node --test.

export const NOTE_MAX = 1000;

export type IncidentAction = 'review' | 'resolve' | 'notifyDrivers' | 'notifyPassengers';

export function incidentActions(
  i: Pick<AdminIncident, 'status' | 'tripId' | 'driversNotifiedAt' | 'passengersNotifiedAt'>,
): IncidentAction[] {
  const actions: IncidentAction[] = [];
  const pending = i.status !== 'RESOLVED';
  if (i.status === 'OPEN') actions.push('review');
  if (pending) actions.push('resolve');
  if (i.tripId !== null && !i.driversNotifiedAt && pending) actions.push('notifyDrivers');
  if (i.tripId !== null && !i.passengersNotifiedAt && pending) actions.push('notifyPassengers');
  return actions;
}

export function noteError(text: string): string | null {
  return text.trim().length > NOTE_MAX ? `La nota admite hasta ${NOTE_MAX} caracteres.` : null;
}

export function notifyText(kind: 'drivers' | 'passengers', count: number): string {
  const [one, many] = kind === 'drivers' ? ['conductor', 'conductores'] : ['pasajero', 'pasajeros'];
  if (count === 0) return `No había ${many} a quienes avisar.`;
  return count === 1 ? `Aviso enviado a 1 ${one}.` : `Aviso enviado a ${count} ${many}.`;
}

const ERROR_TEXT: Record<string, string> = {
  INCIDENT_NOT_OPEN: 'Otro administrador ya la revisó. Se muestra su estado actual.',
  INCIDENT_RESOLVED: 'La incidencia ya está resuelta. Se muestra su estado actual.',
  ALREADY_NOTIFIED: 'Ese aviso ya se había enviado. Se muestra su estado actual.',
  INCIDENT_WITHOUT_TRIP:
    'La incidencia no tiene un viaje asociado, así que no hay recorrido ni línea a los que avisar.',
  NO_DRIVERS_TO_NOTIFY: 'No hay otros conductores con un viaje en curso en este recorrido.',
};

export function incidentErrorText(code: string | undefined, message: string): string {
  if (code && ERROR_TEXT[code]) return ERROR_TEXT[code];
  return message.replace(/\s*\(C\d+(?:,\s*C\d+)*\)/g, '').trim();
}

export function incidentTimeline(
  i: Pick<
    AdminIncident,
    'reportedAt'
    | 'reviewedAt'
    | 'reviewerName'
    | 'resolvedAt'
    | 'driversNotifiedAt'
    | 'passengersNotifiedAt'
  >,
  format: (iso: string) => string,
): string[] {
  const steps: [string, string | null][] = [
    ['Reportada', i.reportedAt],
    [i.reviewerName ? `Revisada por ${i.reviewerName}` : 'Revisada', i.reviewedAt],
    ['Resuelta', i.resolvedAt],
    ['Conductores avisados', i.driversNotifiedAt],
    ['Pasajeros avisados', i.passengersNotifiedAt],
  ];
  return steps.flatMap(([label, at]) => (at ? [`${label} el ${format(at)}`] : []));
}

export function unregisteredLabel(u: UnregisteredStop): string {
  return u.stop ? `Paradero ${u.stop.code} · ${u.stop.name}` : 'Paradero desconocido';
}

export function unregisteredDetail(u: UnregisteredStop, format: (iso: string) => string): string {
  const parts: string[] = [];
  if (u.trip?.lineCode) parts.push(`Línea ${u.trip.lineCode}`);
  if (u.trip?.driverName) parts.push(u.trip.driverName);
  parts.push(`viaje #${u.tripId}`);
  if (!u.reviewedAt) parts.push('Pendiente de revisión');
  else {
    const by = u.reviewerName ? ` por ${u.reviewerName}` : '';
    parts.push(`Revisado${by} el ${format(u.reviewedAt)}`);
  }
  return parts.join(' · ');
}
