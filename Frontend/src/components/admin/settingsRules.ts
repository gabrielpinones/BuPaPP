import type { SettingsField, SettingsValues } from '@/services/admin/settings';

// Replica Backend/src/config/constants.js SETTINGS_LIMITS.
export const SETTINGS_LIMITS = {
  toleranceMinutes: { min: 0, max: 60 },
  staleLocationSeconds: { min: 5, max: 300 },
  lostLocationSeconds: { min: 10, max: 600 },
} as const satisfies Record<SettingsField, { min: number; max: number }>;

export type SettingsForm = Record<SettingsField, string>;

const FIELDS = Object.keys(SETTINGS_LIMITS) as SettingsField[];

const UNITS: Record<SettingsField, string> = {
  toleranceMinutes: 'minutos',
  staleLocationSeconds: 'segundos',
  lostLocationSeconds: 'segundos',
};

export function parseWhole(text: string): number | null {
  const t = text.trim();
  return /^-?\d+$/.test(t) ? Number(t) : null;
}

export function settingsErrors(form: SettingsForm): Partial<Record<SettingsField, string>> {
  const errors: Partial<Record<SettingsField, string>> = {};
  const values: Partial<SettingsValues> = {};
  for (const field of FIELDS) {
    const n = parseWhole(form[field]);
    const { min, max } = SETTINGS_LIMITS[field];
    if (n === null) {
      errors[field] = 'Escribe un número entero.';
    } else if (n < min || n > max) {
      errors[field] = `Entre ${min} y ${max} ${UNITS[field]}.`;
    } else {
      values[field] = n;
    }
  }
  const { staleLocationSeconds: stale, lostLocationSeconds: lost } = values;
  if (stale !== undefined && lost !== undefined && lost <= stale) {
    errors.lostLocationSeconds = `Debe ser mayor que la ubicación atrasada (${stale} s).`;
  }
  return errors;
}

export function settingsChanges(
  form: SettingsForm,
  current: SettingsValues,
): Partial<SettingsValues> {
  const changes: Partial<SettingsValues> = {};
  for (const field of FIELDS) {
    const n = parseWhole(form[field]);
    if (n !== null && n !== current[field]) changes[field] = n;
  }
  return changes;
}

export function settingsToForm(current: SettingsValues): SettingsForm {
  return {
    toleranceMinutes: String(current.toleranceMinutes),
    staleLocationSeconds: String(current.staleLocationSeconds),
    lostLocationSeconds: String(current.lostLocationSeconds),
  };
}

export function serverFieldErrors(details: unknown): Partial<Record<SettingsField, string>> {
  const errors: Partial<Record<SettingsField, string>> = {};
  if (!Array.isArray(details)) return errors;
  for (const entry of details) {
    if (typeof entry !== 'object' || entry === null) continue;
    const { path, message } = entry as { path?: unknown; message?: unknown };
    if (typeof path !== 'string' || typeof message !== 'string' || message === '') continue;
    if (!FIELDS.includes(path as SettingsField)) continue;
    errors[path as SettingsField] ??= message;
  }
  return errors;
}
