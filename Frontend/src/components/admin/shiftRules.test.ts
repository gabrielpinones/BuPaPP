/// <reference types="node" />
import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { ShiftStatus, TripStatus } from '@/services/admin';
import {
  parseLocalDateTime,
  shiftWindow,
  toDateField,
  toTimeField,
  tripStartWithin,
  shiftActions,
  tripActions,
  shiftErrorText,
} from './shiftRules.ts';

test('parseLocalDateTime: valid day month year with time', () => {
  const result = parseLocalDateTime('11/12/2026', '07:00');
  assert.ok(result);
  assert.strictEqual(result.getTime(), new Date(2026, 11, 11, 7, 0).getTime());
});

test('parseLocalDateTime: accepts one-digit day and month', () => {
  const result = parseLocalDateTime('1/2/2026', '07:00');
  assert.ok(result);
  assert.strictEqual(result.getFullYear(), 2026);
  assert.strictEqual(result.getMonth(), 1);
  assert.strictEqual(result.getDate(), 1);
  assert.strictEqual(result.getHours(), 7);
  assert.strictEqual(result.getMinutes(), 0);
});

test('parseLocalDateTime: accepts one-digit hour', () => {
  const result = parseLocalDateTime('11/12/2026', '7:05');
  assert.ok(result);
  assert.strictEqual(result.getHours(), 7);
  assert.strictEqual(result.getMinutes(), 5);
});

test('parseLocalDateTime: rejects invalid date February 29', () => {
  const result = parseLocalDateTime('31/02/2026', '07:00');
  assert.strictEqual(result, null);
});

test('parseLocalDateTime: rejects wrong format with ISO string', () => {
  const result = parseLocalDateTime('2026-12-11', '07:00');
  assert.strictEqual(result, null);
});

test('parseLocalDateTime: rejects invalid hour', () => {
  const result = parseLocalDateTime('11/12/2026', '24:00');
  assert.strictEqual(result, null);
});

test('parseLocalDateTime: rejects invalid minute', () => {
  const result = parseLocalDateTime('11/12/2026', '07:60');
  assert.strictEqual(result, null);
});

test('parseLocalDateTime: rejects empty string', () => {
  const result = parseLocalDateTime('', '');
  assert.strictEqual(result, null);
});

test('parseLocalDateTime: rejects non-date string', () => {
  const result = parseLocalDateTime('abc', '07:00');
  assert.strictEqual(result, null);
});

test('parseLocalDateTime: strips surrounding whitespace', () => {
  const result = parseLocalDateTime(' 11/12/2026 ', ' 07:00 ');
  assert.ok(result);
  assert.strictEqual(result.getTime(), new Date(2026, 11, 11, 7, 0).getTime());
});

test('shiftWindow: same day valid end', () => {
  const result = shiftWindow('11/12/2026', '07:00', '15:00');
  assert.ok(result);
  assert.strictEqual(result.start.getTime(), new Date(2026, 11, 11, 7, 0).getTime());
  assert.strictEqual(result.end.getTime(), new Date(2026, 11, 11, 15, 0).getTime());
});

test('shiftWindow: crosses midnight extended to next day', () => {
  const result = shiftWindow('11/12/2026', '22:00', '06:00');
  assert.ok(result);
  assert.strictEqual(result.start.getTime(), new Date(2026, 11, 11, 22, 0).getTime());
  assert.strictEqual(result.end.getTime(), new Date(2026, 11, 12, 6, 0).getTime());
});

test('shiftWindow: starts and ends same time extends to next day', () => {
  const result = shiftWindow('11/12/2026', '15:00', '15:00');
  assert.ok(result);
  assert.strictEqual(result.start.getTime(), new Date(2026, 11, 11, 15, 0).getTime());
  assert.strictEqual(result.end.getTime(), new Date(2026, 11, 12, 15, 0).getTime());
});

test('shiftWindow: returns null for invalid start time', () => {
  const result = shiftWindow('11/12/2026', '25:00', '15:00');
  assert.strictEqual(result, null);
});

test('shiftWindow: returns null for invalid end time', () => {
  const result = shiftWindow('11/12/2026', '07:00', '33:00');
  assert.strictEqual(result, null);
});

test('toDateField: converts ISO to day month year', () => {
  const iso = new Date(2026, 0, 5, 9, 3).toISOString();
  assert.strictEqual(toDateField(iso), '05/01/2026');
});

test('toTimeField: converts ISO to hours minutes', () => {
  const iso = new Date(2026, 0, 5, 9, 3).toISOString();
  assert.strictEqual(toTimeField(iso), '09:03');
});

test('tripStartWithin: start border inclusive', () => {
  const shift = {
    scheduledStart: new Date(2026, 11, 11, 7, 0).toISOString(),
    scheduledEnd: new Date(2026, 11, 11, 15, 0).toISOString(),
  };
  const result = tripStartWithin(shift, '07:00');
  assert.ok(result);
  assert.strictEqual(result.getTime(), new Date(2026, 11, 11, 7, 0).getTime());
});

test('tripStartWithin: valid hour before end', () => {
  const shift = {
    scheduledStart: new Date(2026, 11, 11, 7, 0).toISOString(),
    scheduledEnd: new Date(2026, 11, 11, 15, 0).toISOString(),
  };
  const result = tripStartWithin(shift, '14:59');
  assert.ok(result);
  assert.strictEqual(result.getTime(), new Date(2026, 11, 11, 14, 59).getTime());
});

test('tripStartWithin: end border excluded', () => {
  const shift = {
    scheduledStart: new Date(2026, 11, 11, 7, 0).toISOString(),
    scheduledEnd: new Date(2026, 11, 11, 15, 0).toISOString(),
  };
  const result = tripStartWithin(shift, '15:00');
  assert.strictEqual(result, null);
});

test('tripStartWithin: before shift start', () => {
  const shift = {
    scheduledStart: new Date(2026, 11, 11, 7, 0).toISOString(),
    scheduledEnd: new Date(2026, 11, 11, 15, 0).toISOString(),
  };
  const result = tripStartWithin(shift, '06:59');
  assert.strictEqual(result, null);
});

test('tripStartWithin: invalid time string', () => {
  const shift = {
    scheduledStart: new Date(2026, 11, 11, 7, 0).toISOString(),
    scheduledEnd: new Date(2026, 11, 11, 15, 0).toISOString(),
  };
  const result = tripStartWithin(shift, 'xx');
  assert.strictEqual(result, null);
});

test('tripStartWithin: midnight cross shift', () => {
  const shift = {
    scheduledStart: new Date(2026, 11, 11, 22, 0).toISOString(),
    scheduledEnd: new Date(2026, 11, 12, 6, 0).toISOString(),
  };
  const result = tripStartWithin(shift, '01:30');
  assert.ok(result);
  assert.strictEqual(result.getTime(), new Date(2026, 11, 12, 1, 30).getTime());
});

test('tripStartWithin: late hour in same day', () => {
  const shift = {
    scheduledStart: new Date(2026, 11, 11, 22, 0).toISOString(),
    scheduledEnd: new Date(2026, 11, 12, 6, 0).toISOString(),
  };
  const result = tripStartWithin(shift, '22:30');
  assert.ok(result);
  assert.strictEqual(result.getTime(), new Date(2026, 11, 11, 22, 30).getTime());
});

test('tripStartWithin: end time border excluded for midnight cross', () => {
  const shift = {
    scheduledStart: new Date(2026, 11, 11, 22, 0).toISOString(),
    scheduledEnd: new Date(2026, 11, 12, 6, 0).toISOString(),
  };
  const result = tripStartWithin(shift, '06:00');
  assert.strictEqual(result, null);
});

test('shiftActions: scheduled includes all options', () => {
  const result = shiftActions('SCHEDULED' as ShiftStatus);
  assert.deepStrictEqual(result, ['edit', 'reassign', 'addTrip', 'cancel']);
});

test('shiftActions: in progress limited options', () => {
  const result = shiftActions('IN_PROGRESS' as ShiftStatus);
  assert.deepStrictEqual(result, ['reassign', 'addTrip']);
});

test('shiftActions: finished and cancelled empty', () => {
  assert.deepStrictEqual(shiftActions('FINISHED' as ShiftStatus), []);
  assert.deepStrictEqual(shiftActions('CANCELLED' as ShiftStatus), []);
  assert.deepStrictEqual(shiftActions('NOT_PERFORMED' as ShiftStatus), []);
});

test('tripActions: scheduled allows edit and cancel', () => {
  const result = tripActions('SCHEDULED' as TripStatus);
  assert.deepStrictEqual(result, ['edit', 'cancel']);
});

test('tripActions: in progress allows cancel only', () => {
  const result = tripActions('IN_PROGRESS' as TripStatus);
  assert.deepStrictEqual(result, ['cancel']);
});

test('tripActions: finished and cancelled empty', () => {
  assert.deepStrictEqual(tripActions('FINISHED' as TripStatus), []);
  assert.deepStrictEqual(tripActions('CANCELLED' as TripStatus), []);
});

test('shiftErrorText: known code overrides message', () => {
  const result = shiftErrorText('VEHICLE_NOT_OPERATIONAL', 'any message');
  assert.strictEqual(result, 'El vehículo no está operativo; elige otro.');
});

test('shiftErrorText: driver conflict with ISO range and reference', () => {
  const message =
    'El conductor ya tiene un turno que se superpone (2026-12-11T12:00:00.000Z – 2026-12-11T15:00:00.000Z) (C76)';
  const result = shiftErrorText(undefined, message);
  assert.strictEqual(result, 'El conductor ya tiene otro turno en ese horario.');
});

test('shiftErrorText: vehicle conflict removes reference', () => {
  const message = 'El vehículo ya está asignado a un turno (C76)';
  const result = shiftErrorText(undefined, message);
  assert.strictEqual(result, 'El vehículo ya tiene otro turno en ese horario.');
});

test('shiftErrorText: removes trailing reference code from summary', () => {
  const message = 'Ya existe un viaje con la secuencia 2 en este turno (C76)';
  const result = shiftErrorText(undefined, message);
  assert.strictEqual(result, 'Ya existe un viaje con la secuencia 2 en este turno');
});

test('shiftErrorText: removes multiple reference codes from summary', () => {
  const message = 'El recorrido falló (C59, C60)';
  const result = shiftErrorText(undefined, message);
  assert.strictEqual(result, 'El recorrido falló');
});

test('shiftErrorText: trailing whitespace trimmed', () => {
  const result = shiftErrorText(undefined, 'leading message (C76) ');
  assert.strictEqual(result, 'leading message');
});

// Chile cambia de horario a medianoche: el término del día siguiente se arma por calendario.
test('shiftWindow and tripStartWithin across a DST change in America/Santiago', () => {
  const previous = process.env.TZ;
  process.env.TZ = 'America/Santiago';
  try {
    for (const date of ['05/09/2026', '04/04/2026']) {
      const window = shiftWindow(date, '22:00', '06:00');
      assert.ok(window);
      assert.strictEqual(window.end.getHours(), 6);
      const shift = { scheduledStart: window.start.toISOString(), scheduledEnd: window.end.toISOString() };
      const trip = tripStartWithin(shift, '02:00');
      assert.ok(trip);
      assert.strictEqual(trip.getHours(), 2);
    }
  } finally {
    process.env.TZ = previous;
  }
});
