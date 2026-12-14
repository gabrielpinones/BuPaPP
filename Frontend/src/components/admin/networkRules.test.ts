/// <reference types="node" />

import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { LineStatus } from '../../services/admin/network';
import type { GeometryStatus, RouteSchedule } from '../../services/networkService';

import {
  normalizeColor,
  lineErrors,
  parseCoordinate,
  stopErrors,
  outsideAntofagasta,
  addStop,
  removeStop,
  moveStop,
  routeStopsError,
  scheduleDays,
  scheduleErrors,
  scheduleSummary,
  toSchedules,
  sameStops,
  sameSchedules,
  lineActions,
  routeActions,
  networkErrorText,
  affectedTripsCount,
  tripsCancelText,
} from './networkRules.ts';

test('normalizeColor: hex without hash', () => {
  assert.strictEqual(normalizeColor('e53935'), '#E53935');
  assert.strictEqual(normalizeColor('ABCDEF'), '#ABCDEF');
});

test('normalizeColor: trims and case', () => {
  assert.strictEqual(normalizeColor(' #abcdef '), '#ABCDEF');
  assert.strictEqual(normalizeColor('   BcD12f '), '#BCD12F');
});

test('lineErrors: valid input gives empty object', () => {
  assert.deepStrictEqual(lineErrors({ code: 'LINE01', name: 'Mi Línea', color: '#E53935' }), {});
});

test('lineErrors: empty code gives validation', () => {
  assert.strictEqual(lineErrors({ code: '', name: 'Mi Línea', color: '#E53935' }).code, 'El código debe tener entre 1 y 10 caracteres.');
});

test('lineErrors: code of 11 chars gives validation', () => {
  assert.strictEqual(lineErrors({ code: '12345678901', name: 'Mi Línea', color: '#E53935' }).code, 'El código debe tener entre 1 y 10 caracteres.');
});

test('lineErrors: code undefined does not validate', () => {
  assert.strictEqual(lineErrors({ name: 'Mi Línea', color: '#E53935' }).code, undefined);
});

test('lineErrors: name of 1 char gives validation', () => {
  assert.strictEqual(lineErrors({ code: 'L1', name: 'A', color: '#E53935' }).name, 'El nombre debe tener entre 2 y 60 caracteres.');
});

test('lineErrors: name of 61 chars gives validation', () => {
  assert.strictEqual(lineErrors({ code: 'L1', name: 'A'.repeat(61), color: '#E53935' }).name, 'El nombre debe tener entre 2 y 60 caracteres.');
});

test('lineErrors: trimmed name of length 1 gives validation', () => {
  assert.strictEqual(lineErrors({ code: 'L1', name: '  A  ', color: '#E53935' }).name, 'El nombre debe tener entre 2 y 60 caracteres.');
});

test('lineErrors: trimmed name of length 2 is valid', () => {
  assert.strictEqual(lineErrors({ code: 'L1', name: '  Ab  ', color: '#E53935' }).name, undefined);
});

test('lineErrors: color validation', () => {
  assert.strictEqual(lineErrors({ code: 'L1', name: 'Mi Línea', color: 'zz' }).color, 'El color debe tener 6 dígitos hexadecimales, por ejemplo #E53935.');
  assert.strictEqual(lineErrors({ code: 'L1', name: 'Mi Línea', color: '#12345' }).color, 'El color debe tener 6 dígitos hexadecimales, por ejemplo #E53935.');
  assert.strictEqual(lineErrors({ code: 'L1', name: 'Mi Línea', color: '#1234567' }).color, 'El color debe tener 6 dígitos hexadecimales, por ejemplo #E53935.');
});

test('lineErrors: color without hash is valid', () => {
  assert.strictEqual(lineErrors({ code: 'L1', name: 'Mi Línea', color: 'e53935' }).color, undefined);
});

test('parseCoordinate: comma and period separators', () => {
  assert.strictEqual(parseCoordinate('-23,65', 'latitude'), -23.65);
  assert.strictEqual(parseCoordinate('-23.65', 'latitude'), -23.65);
  assert.strictEqual(parseCoordinate('-70,4015', 'longitude'), -70.4015);
});

test('parseCoordinate: max latitude valid', () => {
  assert.strictEqual(parseCoordinate('90', 'latitude'), 90);
  assert.strictEqual(parseCoordinate('90.00', 'latitude'), 90);
  assert.strictEqual(parseCoordinate('-90', 'latitude'), -90);
  assert.strictEqual(parseCoordinate('-90.0', 'latitude'), -90);
});

test('parseCoordinate: max latitude exceeded', () => {
  assert.strictEqual(parseCoordinate('90.1', 'latitude'), null);
  assert.strictEqual(parseCoordinate('-90.1', 'latitude'), null);
});

test('parseCoordinate: max longitude valid', () => {
  assert.strictEqual(parseCoordinate('180', 'longitude'), 180);
  assert.strictEqual(parseCoordinate('180.00', 'longitude'), 180);
  assert.strictEqual(parseCoordinate('-180', 'longitude'), -180);
});

test('parseCoordinate: max longitude exceeded', () => {
  assert.strictEqual(parseCoordinate('180.5', 'longitude'), null);
  assert.strictEqual(parseCoordinate('-180.5', 'longitude'), null);
});

test('parseCoordinate: invalid inputs return null', () => {
  assert.strictEqual(parseCoordinate('', 'latitude'), null);
  assert.strictEqual(parseCoordinate('abc', 'latitude'), null);
  assert.strictEqual(parseCoordinate('1e3', 'latitude'), null);
  assert.strictEqual(parseCoordinate('--1', 'latitude'), null);
});

test('stopErrors: valid input gives empty object', () => {
  assert.deepStrictEqual(stopErrors({ code: 'P1', name: 'Paradero 1', latitude: '-23.65', longitude: '-70.40' }), {});
});

test('stopErrors: invalid latitude gives validation', () => {
  assert.strictEqual(stopErrors({ name: 'Paradero 1', latitude: 'abc', longitude: '-70.40' }).latitude, 'La latitud debe ser un número entre -90 y 90, por ejemplo -23.6509.');
});

test('stopErrors: invalid longitude gives validation', () => {
  assert.strictEqual(stopErrors({ name: 'Paradero 1', latitude: '-23.65', longitude: 'abc' }).longitude, 'La longitud debe ser un número entre -180 y 180, por ejemplo -70.3975.');
});

test('stopErrors: code undefined does not validate', () => {
  assert.strictEqual(stopErrors({ name: 'Paradero 1', latitude: '-23.65', longitude: '-70.40' }).code, undefined);
});

test('outsideAntofagasta: coordinate within Antofagasta', () => {
  assert.strictEqual(outsideAntofagasta(-23.65, -70.40), false);
});

test('outsideAntofagasta: inverted coordinates', () => {
  assert.strictEqual(outsideAntofagasta(-70.40, -23.65), true);
});

test('outsideAntofagasta: far north', () => {
  assert.strictEqual(outsideAntofagasta(23.65, -70.40), true);
});

test('addStop: appends at end', () => {
  const stops = [1, 2, 3];
  const newStops = addStop(stops, 4);
  assert.deepStrictEqual(newStops, [1, 2, 3, 4]);
  assert.deepStrictEqual(stops, [1, 2, 3]);
});

test('addStop: duplicate id returns same list', () => {
  const stops = [1, 2, 3];
  const newStops = addStop(stops, 2);
  assert.strictEqual(newStops, stops);
  assert.strictEqual(newStops === stops, true);
});

test('addStop: limit at 50', () => {
  const stops = Array.from({ length: 50 }, (_, i) => i);
  const newStops = addStop(stops, 50);
  assert.strictEqual(newStops, stops);
});

test('removeStop: removes by index', () => {
  const stops = [1, 2, 3, 4];
  const newStops = removeStop(stops, 1);
  assert.deepStrictEqual(newStops, [1, 3, 4]);
  assert.strictEqual(newStops === stops, false);
});

test('moveStop: positive delta moves the stop one place later', () => {
  const stops = [1, 2, 3, 4];
  const newStops = moveStop(stops, 1, 1);
  assert.deepStrictEqual(newStops, [1, 3, 2, 4]);
  assert.strictEqual(newStops === stops, false);
});

test('moveStop: negative delta moves the stop one place earlier', () => {
  const stops = [1, 2, 3, 4];
  const newStops = moveStop(stops, 2, -1);
  assert.deepStrictEqual(newStops, [1, 3, 2, 4]);
  assert.strictEqual(newStops === stops, false);
});

test('moveStop: index 0 with -1 returns equal list', () => {
  const stops = [1, 2, 3, 4];
  const newStops = moveStop(stops, 0, -1);
  assert.strictEqual(newStops, stops);
});

test('moveStop: last index with +1 returns equal list', () => {
  const stops = [1, 2, 3, 4];
  const newStops = moveStop(stops, 3, 1);
  assert.strictEqual(newStops, stops);
});

test('moveStop: does not mutate original', () => {
  const stops = [1, 2, 3, 4];
  const copy = [...stops];
  const newStops = moveStop(stops, 1, 1);
  assert.deepStrictEqual(stops, copy);
  assert.strictEqual(newStops === stops, false);
});

test('routeStopsError: 0 stops gives message', () => {
  assert.strictEqual(routeStopsError([]), 'Elige al menos 2 paraderos.');
});

test('routeStopsError: 1 stop gives message', () => {
  assert.strictEqual(routeStopsError([1]), 'Elige al menos 2 paraderos.');
});

test('routeStopsError: 2 stops gives null', () => {
  assert.strictEqual(routeStopsError([1, 2]), null);
});

test('routeStopsError: 50 stops gives null', () => {
  assert.strictEqual(routeStopsError(Array.from({ length: 50 }, (_, i) => i)), null);
});

test('scheduleDays: returns 7 items with correct day order', () => {
  const schedules = [
    { dayOfWeek: 3, startTime: '07:00', endTime: '15:00' },
    { dayOfWeek: 5, startTime: '08:00', endTime: '16:00' },
  ];
  const days = scheduleDays(schedules);
  assert.strictEqual(days.length, 7);
  assert.strictEqual(days[0].dayOfWeek, 0);
  assert.strictEqual(days[3].dayOfWeek, 3);
  assert.strictEqual(days[6].dayOfWeek, 6);
});

test('scheduleDays: enabled day has startTime and endTime', () => {
  const schedules = [{ dayOfWeek: 1, startTime: '07:00', endTime: '15:00' }];
  const days = scheduleDays(schedules);
  assert.strictEqual(days[1].enabled, true);
  assert.strictEqual(days[1].startTime, '07:00');
  assert.strictEqual(days[1].endTime, '15:00');
});

test('scheduleDays: disabled day has fallback times', () => {
  const schedules: RouteSchedule[] = [];
  const days = scheduleDays(schedules);
  days.forEach((day) => {
    assert.strictEqual(day.enabled, false);
    assert.strictEqual(day.startTime, '06:30');
    assert.strictEqual(day.endTime, '22:30');
  });
});

test('scheduleDays: custom fallback times', () => {
  const fallback = { startTime: '05:30', endTime: '23:30' };
  const schedules: RouteSchedule[] = [];
  const days = scheduleDays(schedules, fallback);
  days.forEach((day) => {
    assert.strictEqual(day.enabled, false);
    assert.strictEqual(day.startTime, '05:30');
    assert.strictEqual(day.endTime, '23:30');
  });
});

test('scheduleErrors: disabled day gives no error', () => {
  const days = Array.from({ length: 7 }, (_, i) => ({ dayOfWeek: i, enabled: false, startTime: '06:30', endTime: '22:30' }));
  const errors = scheduleErrors(days);
  assert.deepStrictEqual(errors, {});
});

const FORMAT_ERROR = 'Usa horas de 24 h con dos dígitos, por ejemplo 06:30.';
const ORDER_ERROR = 'El término debe ser posterior al inicio.';

test('scheduleErrors: invalid start marks only start', () => {
  const days = [{ dayOfWeek: 1, enabled: true, startTime: '6:30', endTime: '22:30' }];
  assert.deepStrictEqual(scheduleErrors(days), { 1: { start: FORMAT_ERROR } });
});

test('scheduleErrors: invalid end marks only end', () => {
  const days = [{ dayOfWeek: 1, enabled: true, startTime: '06:30', endTime: '25:00' }];
  assert.deepStrictEqual(scheduleErrors(days), { 1: { end: FORMAT_ERROR } });
});

test('scheduleErrors: both invalid mark both fields', () => {
  const days = [{ dayOfWeek: 4, enabled: true, startTime: '', endTime: 'abc' }];
  assert.deepStrictEqual(scheduleErrors(days), { 4: { start: FORMAT_ERROR, end: FORMAT_ERROR } });
});

test('scheduleErrors: endTime <= startTime marks only end', () => {
  const days = [{ dayOfWeek: 2, enabled: true, startTime: '08:30', endTime: '08:30' }];
  assert.deepStrictEqual(scheduleErrors(days), { 2: { end: ORDER_ERROR } });
  const earlier = [{ dayOfWeek: 2, enabled: true, startTime: '09:00', endTime: '08:00' }];
  assert.deepStrictEqual(scheduleErrors(earlier), { 2: { end: ORDER_ERROR } });
});

test('scheduleErrors: correct times give no error', () => {
  const days = [{ dayOfWeek: 3, enabled: true, startTime: '07:00', endTime: '15:00' }];
  const errors = scheduleErrors(days);
  assert.deepStrictEqual(errors, {});
});

test('scheduleErrors: keys are only the days with errors', () => {
  const days = [
    { dayOfWeek: 1, enabled: true, startTime: '6:30', endTime: '15:00' },
    { dayOfWeek: 3, enabled: true, startTime: '07:00', endTime: '15:00' },
    { dayOfWeek: 5, enabled: true, startTime: '6:30', endTime: '16:00' },
  ];
  assert.deepStrictEqual(Object.keys(scheduleErrors(days)), ['1', '5']);
});

test('toSchedules: only enabled days returned', () => {
  const days = Array.from({ length: 7 }, (_, i) => ({ dayOfWeek: i, enabled: i !== 3, startTime: i === 3 ? '07:00' : '06:30', endTime: i === 3 ? '15:00' : '22:30' }));
  const schedules = toSchedules(days);
  assert.deepStrictEqual(schedules.map((d) => d.dayOfWeek), [0, 1, 2, 4, 5, 6]);
});

test('toSchedules: objects have no enabled property', () => {
  const days = [{ dayOfWeek: 1, enabled: true, startTime: '07:00', endTime: '15:30' }];
  assert.deepStrictEqual(toSchedules(days), [{ dayOfWeek: 1, startTime: '07:00', endTime: '15:30' }]);
});

test('sameStops: same order true', () => {
  const a = [1, 2, 3];
  const b = [1, 2, 3];
  assert.strictEqual(sameStops(a, b), true);
});

test('sameStops: different order false', () => {
  const a = [1, 2, 3];
  const b = [3, 2, 1];
  assert.strictEqual(sameStops(a, b), false);
});

test('sameStops: different length false', () => {
  const a = [1, 2, 3];
  const b = [1, 2];
  assert.strictEqual(sameStops(a, b), false);
});

test('sameSchedules: same content in different order true', () => {
  const a = [{ dayOfWeek: 3, startTime: '07:00', endTime: '15:00' }, { dayOfWeek: 1, startTime: '08:00', endTime: '16:00' }];
  const b = [{ dayOfWeek: 1, startTime: '08:00', endTime: '16:00' }, { dayOfWeek: 3, startTime: '07:00', endTime: '15:00' }];
  assert.strictEqual(sameSchedules(a, b), true);
});

test('sameSchedules: same startTime/endTime but different dayOfWeek false', () => {
  const a = [{ dayOfWeek: 1, startTime: '07:00', endTime: '15:00' }, { dayOfWeek: 2, startTime: '08:00', endTime: '16:00' }];
  const b = [{ dayOfWeek: 1, startTime: '07:00', endTime: '15:00' }, { dayOfWeek: 1, startTime: '08:00', endTime: '16:00' }];
  assert.strictEqual(sameSchedules(a, b), false);
});

test('sameSchedules: one different time false', () => {
  const a = [{ dayOfWeek: 1, startTime: '07:00', endTime: '15:00' }];
  const b = [{ dayOfWeek: 1, startTime: '07:00', endTime: '16:00' }];
  assert.strictEqual(sameSchedules(a, b), false);
});

test('lineActions: ACTIVE gives edit, suspend, deactivate, delete', () => {
  const actions = lineActions('ACTIVE' as LineStatus);
  assert.deepStrictEqual(actions, ['edit', 'suspend', 'deactivate', 'delete']);
});

test('lineActions: SUSPENDED gives edit, reactivate, deactivate, delete', () => {
  const actions = lineActions('SUSPENDED' as LineStatus);
  assert.deepStrictEqual(actions, ['edit', 'reactivate', 'deactivate', 'delete']);
});

test('lineActions: INACTIVE gives reactivate, delete', () => {
  const actions = lineActions('INACTIVE' as LineStatus);
  assert.deepStrictEqual(actions, ['reactivate', 'delete']);
});

test('routeActions: inactive route gives reactivate, delete', () => {
  const actions = routeActions(false, 'READY' as GeometryStatus);
  assert.deepStrictEqual(actions, ['reactivate', 'delete']);
});

test('routeActions: active READY gives edit, deactivate, delete', () => {
  const actions = routeActions(true, 'READY' as GeometryStatus);
  assert.deepStrictEqual(actions, ['edit', 'deactivate', 'delete']);
});

test('routeActions: active PENDING includes recalculate', () => {
  const actions = routeActions(true, 'PENDING' as GeometryStatus);
  assert.deepStrictEqual(actions, ['edit', 'recalculate', 'deactivate', 'delete']);
});

test('routeActions: active FAILED includes recalculate', () => {
  const actions = routeActions(true, 'FAILED' as GeometryStatus);
  assert.deepStrictEqual(actions, ['edit', 'recalculate', 'deactivate', 'delete']);
});

test('networkErrorText: code STOP_IN_ACTIVE_ROUTES returns its text', () => {
  const result = networkErrorText('STOP_IN_ACTIVE_ROUTES', 'any message');
  assert.strictEqual(result, 'El paradero está en recorridos activos: quítalo de esos recorridos antes de desactivarlo.');
});

test('networkErrorText: code ORS_NOT_CONFIGURED returns its text', () => {
  const result = networkErrorText('ORS_NOT_CONFIGURED', 'any message');
  assert.strictEqual(result, 'El cálculo de trazados no está configurado en el servidor.');
});

test('networkErrorText: code ROUTING_FAILED returns its text', () => {
  const result = networkErrorText('ROUTING_FAILED', 'any message');
  assert.strictEqual(result, 'No se pudo calcular el trazado. Inténtalo de nuevo más tarde.');
});

test('networkErrorText: code INVALID_SCHEDULE returns its text', () => {
  const result = networkErrorText('INVALID_SCHEDULE', 'any message');
  assert.strictEqual(result, 'Un horario termina antes de empezar.');
});

test('networkErrorText: code IN_USE with line has message returns matched text', () => {
  const result = networkErrorText('IN_USE', 'La línea tiene recorridos y no se puede eliminar. Desactívala. (C69)');
  assert.strictEqual(result, 'La línea tiene recorridos y no se puede eliminar. Desactívala.');
});

test('networkErrorText: code IN_USE with stop has message returns matched text', () => {
  const result = networkErrorText('IN_USE', 'El paradero está usado en recorridos y no se puede eliminar. Desactívalo. (C69)');
  assert.strictEqual(result, 'El paradero se usa en recorridos y no se puede eliminar. Desactívalo.');
});

test('networkErrorText: code IN_USE with route has message returns matched text', () => {
  const result = networkErrorText('IN_USE', 'El recorrido tiene viajes y no se puede eliminar. Desactívalo. (C69)');
  assert.strictEqual(result, 'El recorrido ya tuvo viajes y no se puede eliminar. Desactívalo.');
});

test('networkErrorText: code IN_USE with other message returns that message', () => {
  const result = networkErrorText('IN_USE', 'Some other message');
  assert.strictEqual(result, 'Some other message');
});

test('networkErrorText: code undefined with C66 message returns trimmed message', () => {
  const message = 'La línea tiene viajes programados; confirma con force=true para cancelarlos (C66)';
  const result = networkErrorText(undefined, message);
  assert.strictEqual(result, 'La línea tiene viajes programados');
});

test('networkErrorText: code undefined with trip message returns exact message', () => {
  const message = 'Ya existe una línea con ese código';
  const result = networkErrorText(undefined, message);
  assert.strictEqual(result, message);
});

test('networkErrorText: removes (C35, C36) reference', () => {
  const result = networkErrorText(undefined, 'Message (C35, C36)');
  assert.strictEqual(result, 'Message');
});

test('networkErrorText: removes trailing (C76)', () => {
  const result = networkErrorText(undefined, 'Message (C76) ');
  assert.strictEqual(result, 'Message');
});

test('networkErrorText: removes missing reference codes', () => {
  const result = networkErrorText(undefined, 'Message');
  assert.strictEqual(result, 'Message');
});

const weekday = (dayOfWeek: number, startTime = '06:30', endTime = '22:30') => ({
  dayOfWeek,
  startTime,
  endTime,
});

test('scheduleSummary: groups consecutive days with the same hours, Monday first', () => {
  const schedules = [0, 1, 2, 3, 4, 5].map((d) => weekday(d)).concat(weekday(6, '07:00', '22:00'));
  assert.strictEqual(
    scheduleSummary(schedules),
    'Lun–Vie 06:30–22:30 · Sáb 07:00–22:00 · Dom 06:30–22:30',
  );
});

test('scheduleSummary: a gap splits groups even with the same hours', () => {
  assert.strictEqual(scheduleSummary([weekday(1), weekday(3)]), 'Lun 06:30–22:30 · Mié 06:30–22:30');
});

test('scheduleSummary: Saturday and Sunday join as a weekend group', () => {
  assert.strictEqual(scheduleSummary([weekday(0), weekday(6)]), 'Sáb–Dom 06:30–22:30');
});

test('scheduleSummary: no schedules', () => {
  assert.strictEqual(scheduleSummary([]), 'Sin horario');
});

test('outsideAntofagasta: a point south of the city is outside', () => {
  assert.strictEqual(outsideAntofagasta(-24.5, -70.4), true);
});

test('scheduleErrors: a disabled day with invalid hours is not validated', () => {
  const days = [{ dayOfWeek: 2, enabled: false, startTime: 'x', endTime: '00:00' }];
  assert.deepStrictEqual(scheduleErrors(days), {});
});

test('networkErrorText: removes every reference, not only the first', () => {
  assert.strictEqual(
    networkErrorText(undefined, 'El horario (C36) no calza con el recorrido (C35)'),
    'El horario no calza con el recorrido',
  );
});

test('affectedTripsCount: array length', () => {
  assert.strictEqual(affectedTripsCount({ affected: [{ id: 1 }, { id: 2 }] }), 2);
});

test('affectedTripsCount: empty array is 0', () => {
  assert.strictEqual(affectedTripsCount({ affected: [] }), 0);
});

test('affectedTripsCount: missing affected is null', () => {
  assert.strictEqual(affectedTripsCount({}), null);
});

test('affectedTripsCount: odd types are null', () => {
  assert.strictEqual(affectedTripsCount({ affected: 3 }), null);
  assert.strictEqual(affectedTripsCount({ affected: 'x' }), null);
  assert.strictEqual(affectedTripsCount('x'), null);
  assert.strictEqual(affectedTripsCount(7), null);
  assert.strictEqual(affectedTripsCount(undefined), null);
});

test('affectedTripsCount: null is null', () => {
  assert.strictEqual(affectedTripsCount(null), null);
});

test('tripsCancelText: singular and plural', () => {
  assert.strictEqual(tripsCancelText(1), 'Se cancelará 1 viaje programado.');
  assert.strictEqual(tripsCancelText(3), 'Se cancelarán 3 viajes programados.');
});
