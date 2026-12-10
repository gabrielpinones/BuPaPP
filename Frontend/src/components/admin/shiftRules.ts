import type { ShiftStatus, TripStatus } from '@/services/admin';

// Los campos de fecha y hora se leen en la zona del dispositivo: el admin opera en Chile.

const DATE_FIELD = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/;
const TIME_FIELD = /^([01]?\d|2[0-3]):([0-5]\d)$/;

// Día siguiente por calendario y no +24 h: en Chile el cambio de horario es a medianoche.
const nextDay = (d: Date) =>
  new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1, d.getHours(), d.getMinutes());

/** «dd/mm/aaaa» y «hh:mm» a un instante; null si el texto no es una fecha u hora real. */
export function parseLocalDateTime(date: string, time: string): Date | null {
  const d = DATE_FIELD.exec(date.trim());
  const t = TIME_FIELD.exec(time.trim());
  if (!d || !t) return null;
  const [day, month, year] = [Number(d[1]), Number(d[2]), Number(d[3])];
  const value = new Date(year, month - 1, day, Number(t[1]), Number(t[2]));
  // new Date corre los días sobrantes al mes siguiente: 31/02 no es una fecha.
  if (value.getDate() !== day || value.getMonth() !== month - 1) return null;
  return value;
}

/** Horario del turno. Si el término no es posterior al inicio, termina al día siguiente. */
export function shiftWindow(
  date: string,
  startTime: string,
  endTime: string,
): { start: Date; end: Date } | null {
  const start = parseLocalDateTime(date, startTime);
  const sameDayEnd = parseLocalDateTime(date, endTime);
  if (!start || !sameDayEnd) return null;
  const end = sameDayEnd > start ? sameDayEnd : nextDay(sameDayEnd);
  return { start, end };
}

const pad = (n: number) => String(n).padStart(2, '0');

export const toDateField = (iso: string) => {
  const d = new Date(iso);
  return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()}`;
};

export const toTimeField = (iso: string) => {
  const d = new Date(iso);
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
};

/**
 * Inicio de un viaje a la hora «hh:mm» dentro del turno, aunque el turno cruce la medianoche.
 * El backend exige inicio >= inicio del turno y < término (C76); fuera de eso, null.
 */
export function tripStartWithin(
  shift: { scheduledStart: string; scheduledEnd: string },
  time: string,
): Date | null {
  const start = new Date(shift.scheduledStart);
  const end = new Date(shift.scheduledEnd);
  const sameDay = parseLocalDateTime(toDateField(shift.scheduledStart), time);
  if (!sameDay) return null;
  const candidate = sameDay >= start ? sameDay : nextDay(sameDay);
  return candidate < end ? candidate : null;
}

export type ShiftAction = 'edit' | 'reassign' | 'addTrip' | 'cancel';
export type TripAction = 'edit' | 'cancel';

// C75: un turno en curso solo admite cambiar el vehículo y agregar viajes.
export function shiftActions(status: ShiftStatus): ShiftAction[] {
  if (status === 'SCHEDULED') return ['edit', 'reassign', 'addTrip', 'cancel'];
  if (status === 'IN_PROGRESS') return ['reassign', 'addTrip'];
  return [];
}

// C75: solo se editan viajes no iniciados; uno en curso aún se puede cancelar.
export function tripActions(status: TripStatus): TripAction[] {
  if (status === 'SCHEDULED') return ['edit', 'cancel'];
  if (status === 'IN_PROGRESS') return ['cancel'];
  return [];
}

const ERROR_TEXT: Record<string, string> = {
  USER_DISABLED: 'El conductor está deshabilitado.',
  VEHICLE_DISABLED: 'El vehículo está deshabilitado.',
  VEHICLE_NOT_OPERATIONAL: 'El vehículo no está operativo; elige otro.',
  SHIFT_NOT_SCHEDULED:
    'El turno ya comenzó o terminó: solo se pueden cambiar su vehículo y sus viajes pendientes.',
  SHIFT_CLOSED: 'El turno está cerrado y no admite cambios.',
  TRIP_NOT_SCHEDULED: 'El viaje ya comenzó y no se puede editar.',
  TRIP_CLOSED: 'El viaje ya terminó o fue cancelado.',
  ROUTE_INACTIVE: 'El recorrido está desactivado.',
  LINE_INACTIVE: 'La línea del recorrido está desactivada.',
  ROUTE_GEOMETRY_FAILED: 'El trazado del recorrido falló; recalcúlalo antes de asignarlo.',
};

// El 409 de solape trae el rango en ISO y la referencia al documento de decisiones.
const OVERLAP_TEXT: [prefix: string, text: string][] = [
  ['El conductor ya tiene un turno', 'El conductor ya tiene otro turno en ese horario.'],
  ['El vehículo ya está asignado', 'El vehículo ya tiene otro turno en ese horario.'],
];

/** Texto para el admin a partir del código y el mensaje del backend. */
export function shiftErrorText(code: string | undefined, message: string): string {
  if (code && ERROR_TEXT[code]) return ERROR_TEXT[code];
  const overlap = OVERLAP_TEXT.find(([prefix]) => message.startsWith(prefix));
  if (overlap) return overlap[1];
  return message.replace(/\s*\(C\d+(?:,\s*C\d+)*\)/g, '').trim();
}
