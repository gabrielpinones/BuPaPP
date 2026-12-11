/// <reference types="node" />

import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { AdminIncident, UnregisteredStop } from '../../services/admin/incidents.ts';

import {
  incidentActions,
  noteError,
  notifyText,
  incidentErrorText,
  incidentTimeline,
  unregisteredLabel,
  unregisteredDetail,
} from './incidentRules.ts';

const incident = (overrides: Partial<AdminIncident> = {}): AdminIncident => ({
  id: 1,
  type: 'VEHICLE',
  severity: 'MEDIUM',
  description: 'Falla',
  photoUrl: null,
  status: 'OPEN',
  adminNote: null,
  driverId: 2,
  driverName: 'Ana',
  vehicleId: 3,
  vehicleIdentifier: 'AB1234',
  tripId: 10,
  routeId: 4,
  lineId: 5,
  lineCode: 'L1',
  reportedAt: '2026-01-01T10:00:00Z',
  reviewedBy: null,
  reviewerName: null,
  reviewedAt: null,
  resolvedAt: null,
  driversNotifiedAt: null,
  passengersNotifiedAt: null,
  ...overrides,
});

const unregistered = (overrides: Partial<UnregisteredStop> = {}): UnregisteredStop => ({
  id: 1,
  tripId: 10,
  stopOrder: 2,
  passStatus: 'UNREGISTERED',
  reviewedBy: null,
  reviewerName: null,
  reviewedAt: null,
  stop: { id: 7, code: 'P-07', name: 'Plaza' },
  trip: {
    id: 10,
    status: 'IN_PROGRESS',
    lineId: 5,
    lineCode: 'L1',
    driverId: 2,
    driverName: 'Ana',
  },
  ...overrides,
});

const fmt = (iso: string) => `<${iso}>`;

test('incidentActions: abierta con viaje y sin avisos ofrece las cuatro acciones en orden', () => {
  assert.deepEqual(incidentActions(incident()), [
    'review',
    'resolve',
    'notifyDrivers',
    'notifyPassengers',
  ]);
});

test('incidentActions: revisada no ofrece revisar', () => {
  assert.deepEqual(incidentActions(incident({ status: 'REVIEWED' })), [
    'resolve',
    'notifyDrivers',
    'notifyPassengers',
  ]);
});

test('incidentActions: resuelta no ofrece acciones', () => {
  assert.deepEqual(incidentActions(incident({ status: 'RESOLVED' })), []);
});

test('incidentActions: resuelta sin viaje no ofrece acciones', () => {
  assert.deepEqual(incidentActions(incident({ status: 'RESOLVED', tripId: null })), []);
});

test('incidentActions: revisada con ambos avisos enviados solo ofrece resolver', () => {
  assert.deepEqual(
    incidentActions(
      incident({
        status: 'REVIEWED',
        driversNotifiedAt: '2026-01-01T11:00:00Z',
        passengersNotifiedAt: '2026-01-01T11:05:00Z',
      }),
    ),
    ['resolve'],
  );
});

test('incidentActions: sin viaje no ofrece avisos', () => {
  assert.deepEqual(incidentActions(incident({ tripId: null })), ['review', 'resolve']);
});

test('incidentActions: conductores ya avisados omite notifyDrivers', () => {
  assert.deepEqual(incidentActions(incident({ driversNotifiedAt: '2026-01-01T11:00:00Z' })), [
    'review',
    'resolve',
    'notifyPassengers',
  ]);
});

test('incidentActions: pasajeros ya avisados omite notifyPassengers', () => {
  assert.deepEqual(incidentActions(incident({ passengersNotifiedAt: '2026-01-01T11:00:00Z' })), [
    'review',
    'resolve',
    'notifyDrivers',
  ]);
});

test('noteError: 1000 caracteres es válido', () => {
  assert.equal(noteError('a'.repeat(1000)), null);
});

test('noteError: 1001 caracteres devuelve texto de error', () => {
  assert.equal(noteError('a'.repeat(1001)), 'La nota admite hasta 1000 caracteres.');
});

test('noteError: los espacios alrededor no cuentan', () => {
  assert.equal(noteError(`  ${'a'.repeat(1000)}  `), null);
});

test('notifyText: conductores con 0, 1 y 3', () => {
  assert.equal(notifyText('drivers', 0), 'No había conductores a quienes avisar.');
  assert.equal(notifyText('drivers', 1), 'Aviso enviado a 1 conductor.');
  assert.equal(notifyText('drivers', 3), 'Aviso enviado a 3 conductores.');
});

test('notifyText: pasajeros con 0, 1 y 3', () => {
  assert.equal(notifyText('passengers', 0), 'No había pasajeros a quienes avisar.');
  assert.equal(notifyText('passengers', 1), 'Aviso enviado a 1 pasajero.');
  assert.equal(notifyText('passengers', 3), 'Aviso enviado a 3 pasajeros.');
});

test('incidentErrorText: código INCIDENT_NOT_OPEN devuelve su texto', () => {
  assert.equal(
    incidentErrorText('INCIDENT_NOT_OPEN', 'x'),
    'Otro administrador ya la revisó. Se muestra su estado actual.',
  );
});

test('incidentErrorText: código INCIDENT_RESOLVED devuelve su texto', () => {
  assert.equal(
    incidentErrorText('INCIDENT_RESOLVED', 'La incidencia ya está resuelta; no se envían avisos'),
    'La incidencia ya está resuelta. Se muestra su estado actual.',
  );
});

test('incidentErrorText: código ALREADY_NOTIFIED devuelve su texto', () => {
  assert.equal(
    incidentErrorText('ALREADY_NOTIFIED', 'x'),
    'Ese aviso ya se había enviado. Se muestra su estado actual.',
  );
});

test('incidentErrorText: código INCIDENT_WITHOUT_TRIP devuelve su texto', () => {
  assert.equal(
    incidentErrorText('INCIDENT_WITHOUT_TRIP', 'x'),
    'La incidencia no tiene un viaje asociado, así que no hay recorrido ni línea a los que avisar.',
  );
});

test('incidentErrorText: código NO_DRIVERS_TO_NOTIFY devuelve su texto', () => {
  assert.equal(
    incidentErrorText('NO_DRIVERS_TO_NOTIFY', 'x'),
    'No hay otros conductores con un viaje en curso en este recorrido.',
  );
});

test('incidentErrorText: código desconocido quita referencias (C61) y (C03, C80)', () => {
  assert.equal(incidentErrorText('OTRO', 'Falló algo (C61)'), 'Falló algo');
  assert.equal(incidentErrorText('OTRO', '  Falló otra cosa (C03, C80) '), 'Falló otra cosa');
});

test('incidentErrorText: sin código usa el mensaje', () => {
  assert.equal(incidentErrorText(undefined, 'Sin red'), 'Sin red');
});

test('incidentTimeline: solo reportada da una línea', () => {
  assert.deepEqual(incidentTimeline(incident(), fmt), ['Reportada el <2026-01-01T10:00:00Z>']);
});

test('incidentTimeline: revisada con nombre muestra quién', () => {
  const lines = incidentTimeline(incident({ reviewedAt: 'r', reviewerName: 'Eva' }), fmt);
  assert.equal(lines[1], 'Revisada por Eva el <r>');
});

test('incidentTimeline: todos los hitos salen en orden', () => {
  const lines = incidentTimeline(
    incident({
      reviewedAt: 'r',
      resolvedAt: 's',
      driversNotifiedAt: 'd',
      passengersNotifiedAt: 'p',
    }),
    fmt,
  );
  assert.deepEqual(lines, [
    'Reportada el <2026-01-01T10:00:00Z>',
    'Revisada el <r>',
    'Resuelta el <s>',
    'Conductores avisados el <d>',
    'Pasajeros avisados el <p>',
  ]);
});

test('unregisteredLabel: con paradero muestra código y nombre', () => {
  assert.equal(unregisteredLabel(unregistered()), 'Paradero P-07 · Plaza');
});

test('unregisteredLabel: sin paradero dice desconocido', () => {
  assert.equal(unregisteredLabel(unregistered({ stop: null })), 'Paradero desconocido');
});

test('unregisteredDetail: completo y pendiente', () => {
  assert.equal(
    unregisteredDetail(unregistered(), fmt),
    'Línea L1 · Ana · viaje #10 · Pendiente de revisión',
  );
});

test('unregisteredDetail: revisado muestra la fecha', () => {
  assert.equal(
    unregisteredDetail(unregistered({ reviewedAt: 'x' }), fmt),
    'Línea L1 · Ana · viaje #10 · Revisado el <x>',
  );
});

test('unregisteredDetail: revisado con nombre muestra quién', () => {
  assert.equal(
    unregisteredDetail(unregistered({ reviewedAt: 'x', reviewedBy: 9, reviewerName: 'Eva' }), fmt),
    'Línea L1 · Ana · viaje #10 · Revisado por Eva el <x>',
  );
});

test('unregisteredDetail: sin lineCode ni driverName solo viaje y estado', () => {
  const u = unregistered();
  u.trip = { ...u.trip!, lineCode: null, driverName: null };
  assert.equal(unregisteredDetail(u, fmt), 'viaje #10 · Pendiente de revisión');
});

test('unregisteredDetail: trip null solo viaje y estado', () => {
  assert.equal(
    unregisteredDetail(unregistered({ trip: null }), fmt),
    'viaje #10 · Pendiente de revisión',
  );
});
