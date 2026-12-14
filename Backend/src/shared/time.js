import { DateTime } from 'luxon';
import { BUSINESS_TIMEZONE } from '../config/constants.js';

// La BD y la API usan UTC en ISO 8601; los horarios de recorridos y turnos se
// interpretan en America/Santiago, con cambio de horario (Luxon lo resuelve).

export function nowUtc() {
  return DateTime.now().toUTC();
}

export function isoNowUtc() {
  return nowUtc().toISO();
}

// Acepta ISO 8601, Date de JS o DateTime; devuelve DateTime en UTC.
export function toUtc(value) {
  const dt =
    value instanceof DateTime
      ? value
      : value instanceof Date
        ? DateTime.fromJSDate(value)
        : DateTime.fromISO(value);
  if (!dt.isValid) throw new Error(`Fecha inválida: ${value}`);
  return dt.toUTC();
}

export function toIsoUtc(value) {
  return toUtc(value).toISO();
}

// Devuelve el instante en la zona horaria de negocio (America/Santiago).
export function toBusinessZone(value) {
  return toUtc(value).setZone(BUSINESS_TIMEZONE);
}

// Interpreta una fecha y hora de negocio (p. ej. '2026-07-15', '08:30') en
// America/Santiago y la devuelve en UTC. Luxon resuelve el cambio de horario.
export function businessDateTimeToUtc(dateStr, timeStr) {
  const dt = DateTime.fromISO(`${dateStr}T${timeStr}`, { zone: BUSINESS_TIMEZONE });
  if (!dt.isValid) throw new Error(`Horario inválido: ${dateStr} ${timeStr}`);
  return dt.toUTC();
}
