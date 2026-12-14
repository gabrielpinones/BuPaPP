import type { LineStatus } from '@/services/admin/network';
import type { GeometryStatus, RouteSchedule } from '@/services/networkService';

// Reglas del catálogo de red del admin (ADM-01). Sin imports de valor: corren en node --test.

export type FieldErrors<K extends string> = Partial<Record<K, string>>;

const COLOR = /^#[0-9A-F]{6}$/;
const TIME_FIELD = /^([01]\d|2[0-3]):([0-5]\d)$/;

export const MIN_ROUTE_STOPS = 2;
export const MAX_ROUTE_STOPS = 50;

export const DAY_NAMES = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'];

// «e53935» o «#E53935» quedan como «#E53935».
export function normalizeColor(text: string): string {
  const trimmed = text.trim().toUpperCase();
  return trimmed.startsWith('#') ? trimmed : `#${trimmed}`;
}

export function lineErrors(
  data: { code?: string; name: string; color: string },
): FieldErrors<'code' | 'name' | 'color'> {
  const errors: FieldErrors<'code' | 'name' | 'color'> = {};
  if (data.code !== undefined) {
    const code = data.code.trim();
    if (code.length < 1 || code.length > 10) errors.code = 'El código debe tener entre 1 y 10 caracteres.';
  }
  const name = data.name.trim();
  if (name.length < 2 || name.length > 60) errors.name = 'El nombre debe tener entre 2 y 60 caracteres.';
  if (!COLOR.test(normalizeColor(data.color))) {
    errors.color = 'El color debe tener 6 dígitos hexadecimales, por ejemplo #E53935.';
  }
  return errors;
}

// Acepta coma o punto decimal; null si no es un número dentro del rango.
export function parseCoordinate(text: string, kind: 'latitude' | 'longitude'): number | null {
  const normalized = text.trim().replace(',', '.');
  if (!/^-?\d+(\.\d+)?$/.test(normalized)) return null;
  const value = Number(normalized);
  const limit = kind === 'latitude' ? 90 : 180;
  return value >= -limit && value <= limit ? value : null;
}

export function stopErrors(data: {
  code?: string;
  name: string;
  latitude: string;
  longitude: string;
}): FieldErrors<'code' | 'name' | 'latitude' | 'longitude'> {
  const errors: FieldErrors<'code' | 'name' | 'latitude' | 'longitude'> = {};
  if (data.code !== undefined) {
    const code = data.code.trim();
    if (code.length < 1 || code.length > 10) errors.code = 'El código debe tener entre 1 y 10 caracteres.';
  }
  const name = data.name.trim();
  if (name.length < 2 || name.length > 60) errors.name = 'El nombre debe tener entre 2 y 60 caracteres.';
  if (parseCoordinate(data.latitude, 'latitude') === null) {
    errors.latitude = 'La latitud debe ser un número entre -90 y 90, por ejemplo -23.6509.';
  }
  if (parseCoordinate(data.longitude, 'longitude') === null) {
    errors.longitude = 'La longitud debe ser un número entre -180 y 180, por ejemplo -70.3975.';
  }
  return errors;
}

// Aviso, no error: un paradero fuera de Antofagasta suele ser una coordenada invertida o con el
// signo equivocado.
export const outsideAntofagasta = (latitude: number, longitude: number) =>
  latitude < -23.85 || latitude > -23.4 || longitude < -70.55 || longitude > -70.25;

// Paraderos de un recorrido, en orden. Las funciones devuelven una lista nueva.
export function addStop(stopIds: number[], stopId: number): number[] {
  if (stopIds.includes(stopId) || stopIds.length >= MAX_ROUTE_STOPS) return stopIds;
  return [...stopIds, stopId];
}

export function removeStop(stopIds: number[], index: number): number[] {
  return stopIds.filter((_, i) => i !== index);
}

export function moveStop(stopIds: number[], index: number, delta: -1 | 1): number[] {
  const target = index + delta;
  if (index < 0 || index >= stopIds.length || target < 0 || target >= stopIds.length) return stopIds;
  const next = [...stopIds];
  [next[index], next[target]] = [next[target], next[index]];
  return next;
}

export const routeStopsError = (stopIds: number[]) =>
  stopIds.length < MIN_ROUTE_STOPS ? `Elige al menos ${MIN_ROUTE_STOPS} paraderos.` : null;

// Horario semanal del editor: un día por fila, de domingo (0) a sábado (6).
export interface ScheduleDay {
  dayOfWeek: number;
  enabled: boolean;
  startTime: string;
  endTime: string;
}

export function scheduleDays(
  schedules: RouteSchedule[],
  fallback = { startTime: '06:30', endTime: '22:30' },
): ScheduleDay[] {
  return DAY_NAMES.map((_, dayOfWeek) => {
    const found = schedules.find((s) => s.dayOfWeek === dayOfWeek);
    return found
      ? { dayOfWeek, enabled: true, startTime: found.startTime, endTime: found.endTime }
      : { dayOfWeek, enabled: false, ...fallback };
  });
}

export interface ScheduleDayErrors {
  start?: string;
  end?: string;
}

const TIME_FORMAT_ERROR = 'Usa horas de 24 h con dos dígitos, por ejemplo 06:30.';

// Los días sin operación no se validan. Las horas son HH:MM de 24 h, como pide el backend.
// El orden solo se compara con ambas horas bien formadas.
export function scheduleErrors(days: ScheduleDay[]): Record<number, ScheduleDayErrors> {
  const errors: Record<number, ScheduleDayErrors> = {};
  for (const day of days) {
    if (!day.enabled) continue;
    const dayErrors: ScheduleDayErrors = {};
    const startValid = TIME_FIELD.test(day.startTime);
    const endValid = TIME_FIELD.test(day.endTime);
    if (!startValid) dayErrors.start = TIME_FORMAT_ERROR;
    if (!endValid) dayErrors.end = TIME_FORMAT_ERROR;
    if (startValid && endValid && day.endTime <= day.startTime) {
      dayErrors.end = 'El término debe ser posterior al inicio.';
    }
    if (dayErrors.start || dayErrors.end) errors[day.dayOfWeek] = dayErrors;
  }
  return errors;
}

export const toSchedules = (days: ScheduleDay[]): RouteSchedule[] =>
  days
    .filter((d) => d.enabled)
    .map(({ dayOfWeek, startTime, endTime }) => ({ dayOfWeek, startTime, endTime }));

export const sameStops = (a: number[], b: number[]) =>
  a.length === b.length && a.every((id, i) => id === b[i]);

export function sameSchedules(a: RouteSchedule[], b: RouteSchedule[]): boolean {
  const key = (list: RouteSchedule[]) =>
    list
      .slice()
      .sort((x, y) => x.dayOfWeek - y.dayOfWeek)
      .map((s) => `${s.dayOfWeek}:${s.startTime}-${s.endTime}`)
      .join(',');
  return key(a) === key(b);
}

const SHORT_DAYS = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'];
const WEEK_ORDER = [1, 2, 3, 4, 5, 6, 0];

// «Lun–Vie 06:30–22:30 · Sáb 07:00–22:00»: agrupa días seguidos (de lunes a domingo) con el
// mismo horario.
export function scheduleSummary(schedules: RouteSchedule[]): string {
  const groups: { days: number[]; hours: string }[] = [];
  let previous: number | null = null;
  for (const day of WEEK_ORDER) {
    const found = schedules.find((s) => s.dayOfWeek === day);
    if (!found) {
      previous = null;
      continue;
    }
    const hours = `${found.startTime}–${found.endTime}`;
    const last = groups[groups.length - 1];
    if (last && previous !== null && last.hours === hours) last.days.push(day);
    else groups.push({ days: [day], hours });
    previous = day;
  }
  if (groups.length === 0) return 'Sin horario';
  return groups
    .map(({ days, hours }) => {
      const first = SHORT_DAYS[days[0]];
      const label = days.length === 1 ? first : `${first}–${SHORT_DAYS[days[days.length - 1]]}`;
      return `${label} ${hours}`;
    })
    .join(' · ');
}

export type LineAction = 'edit' | 'suspend' | 'reactivate' | 'deactivate' | 'delete';
export type RouteAction = 'edit' | 'recalculate' | 'reactivate' | 'deactivate' | 'delete';

// Eliminar se ofrece siempre: el backend solo lo permite sin recorridos (C69) y explica por qué.
export function lineActions(status: LineStatus): LineAction[] {
  if (status === 'ACTIVE') return ['edit', 'suspend', 'deactivate', 'delete'];
  if (status === 'SUSPENDED') return ['edit', 'reactivate', 'deactivate', 'delete'];
  return ['reactivate', 'delete'];
}

export function routeActions(isActive: boolean, geometryStatus: GeometryStatus): RouteAction[] {
  if (!isActive) return ['reactivate', 'delete'];
  return geometryStatus === 'READY'
    ? ['edit', 'deactivate', 'delete']
    : ['edit', 'recalculate', 'deactivate', 'delete'];
}

const ERROR_TEXT: Record<string, string> = {
  STOP_IN_ACTIVE_ROUTES:
    'El paradero está en recorridos activos: quítalo de esos recorridos antes de desactivarlo.',
  ORS_NOT_CONFIGURED: 'El cálculo de trazados no está configurado en el servidor.',
  ROUTING_FAILED: 'No se pudo calcular el trazado. Inténtalo de nuevo más tarde.',
  ROUTING_PROVIDER_ERROR: 'No se pudo calcular el trazado. Inténtalo de nuevo más tarde.',
  INVALID_SCHEDULE: 'Un horario termina antes de empezar.',
};

// IN_USE comparte código entre línea, paradero y recorrido: se distingue por el mensaje.
const IN_USE_TEXT: [string, string][] = [
  ['La línea tiene recorridos', 'La línea tiene recorridos y no se puede eliminar. Desactívala.'],
  ['El paradero está usado', 'El paradero se usa en recorridos y no se puede eliminar. Desactívalo.'],
  ['El recorrido tiene viajes', 'El recorrido ya tuvo viajes y no se puede eliminar. Desactívalo.'],
];

export function networkErrorText(code: string | undefined, message: string): string {
  if (code && ERROR_TEXT[code]) return ERROR_TEXT[code];
  if (code === 'IN_USE') {
    const match = IN_USE_TEXT.find(([prefix]) => message.startsWith(prefix));
    if (match) return match[1];
  }
  return message
    .replace(/;\s*confirma con force=true[^(]*/, '')
    .replace(/\s*\(C\d+(?:,\s*C\d+)*\)/g, '')
    .trim();
}

export function affectedTripsCount(details: unknown): number | null {
  if (typeof details !== 'object' || details === null) return null;
  const affected = (details as { affected?: unknown }).affected;
  return Array.isArray(affected) ? affected.length : null;
}

export function tripsCancelText(n: number): string {
  return n === 1 ? 'Se cancelará 1 viaje programado.' : `Se cancelarán ${n} viajes programados.`;
}
