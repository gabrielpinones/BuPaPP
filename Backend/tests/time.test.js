import { describe, expect, it } from 'vitest';
import {
  businessDateTimeToUtc,
  isoNowUtc,
  nowUtc,
  toBusinessZone,
  toIsoUtc,
} from '../src/shared/time.js';

describe('utilidades de tiempo (Luxon, UTC y America/Santiago)', () => {
  it('nowUtc devuelve un DateTime en UTC', () => {
    expect(nowUtc().zoneName).toBe('UTC');
  });

  it('isoNowUtc devuelve ISO 8601 en UTC', () => {
    expect(isoNowUtc()).toMatch(/Z$/);
  });

  it('America/Santiago es UTC-3 en verano (enero)', () => {
    expect(toBusinessZone('2026-01-15T12:00:00Z').offset).toBe(-180);
  });

  it('America/Santiago es UTC-4 en invierno (julio)', () => {
    expect(toBusinessZone('2026-07-15T12:00:00Z').offset).toBe(-240);
  });

  it('interpreta horarios de negocio con el cambio de horario correcto', () => {
    // Invierno (UTC-4): 08:30 en Santiago = 12:30 UTC
    expect(businessDateTimeToUtc('2026-07-15', '08:30').toISO()).toBe('2026-07-15T12:30:00.000Z');
    // Verano (UTC-3): 08:30 en Santiago = 11:30 UTC
    expect(businessDateTimeToUtc('2026-01-15', '08:30').toISO()).toBe('2026-01-15T11:30:00.000Z');
  });

  it('toIsoUtc normaliza cualquier entrada a ISO en UTC', () => {
    expect(toIsoUtc('2026-07-15T08:30:00-04:00')).toBe('2026-07-15T12:30:00.000Z');
  });

  it('rechaza fechas inválidas', () => {
    expect(() => toIsoUtc('no-es-una-fecha')).toThrow();
  });
});
