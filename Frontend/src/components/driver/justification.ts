import type { Shift } from '@/services/driverService';

export const JUSTIFICATION_WINDOW_MS = 24 * 60 * 60 * 1000; // C63
export const JUSTIFICATION_MAX_LENGTH = 2000;

type ShiftEnd = Pick<Shift, 'scheduledEnd' | 'actualEnd'>;

// El plazo cuenta desde el término real si el turno cerró, o desde el previsto.
export function justificationDeadline(shift: ShiftEnd): number {
  return Date.parse(shift.actualEnd ?? shift.scheduledEnd) + JUSTIFICATION_WINDOW_MS;
}

// El backend la cierra solo con now > plazo: en el instante exacto sigue abierta.
export function isJustificationOpen(shift: ShiftEnd, now: number): boolean {
  return now <= justificationDeadline(shift);
}

export function validateJustification(text: string): string | null {
  const trimmed = text.trim();
  if (trimmed.length === 0) return 'Escribe el motivo del atraso.';
  if (trimmed.length > JUSTIFICATION_MAX_LENGTH) {
    return `El motivo admite hasta ${JUSTIFICATION_MAX_LENGTH} caracteres.`;
  }
  return null;
}
