/// <reference types="node" />
import { test } from 'node:test';
import assert from 'node:assert/strict';

import { NOTICE_TYPES } from './noticeTypes.ts';

const TYPES_BY_ROLE = {
  PASSENGER: [
    'STOP_NEXT',
    'TRIP_ENDED_EARLY',
    'TRIP_CANCELLED',
    'ROUTE_INCIDENT',
    'FAVORITE_LINE_SUSPENDED',
    'FAVORITE_LINE_REACTIVATED',
  ],
  DRIVER: [
    'SHIFT_UPCOMING',
    'ASSIGNMENT_CHANGED',
    'ROUTE_INCIDENT',
    'GPS_LOST',
    'VEHICLE_STATUS_CHANGED',
  ],
  ADMIN: [
    'SHIFT_NOT_STARTED',
    'NEW_INCIDENT',
    'VEHICLE_OUT_OF_SERVICE',
    'LOCATION_STALE',
  ],
} as const;

const LOCKED_TYPES = [
  'STOP_NEXT',
  'GPS_LOST',
  'LOCATION_STALE',
  'VEHICLE_STATUS_CHANGED',
  'VEHICLE_OUT_OF_SERVICE',
] as const;

test('todos los tipos de los tres roles tienen título y descripción no vacíos', () => {
  for (const types of Object.values(TYPES_BY_ROLE)) {
    for (const type of types) {
      const entry = NOTICE_TYPES[type];
      assert.ok(entry, `Falta ${type} en NOTICE_TYPES`);
      assert.ok(entry.title.trim().length > 0, `${type} debe tener title no vacío`);
      assert.ok(entry.description.trim().length > 0, `${type} debe tener description no vacía`);
    }
  }
});

test('cada aviso no desactivable tiene lockedNote no vacío', () => {
  for (const type of LOCKED_TYPES) {
    const note = NOTICE_TYPES[type]?.lockedNote;
    assert.equal(typeof note, 'string', `${type} debe definir lockedNote`);
    assert.ok(note && note.trim().length > 0, `${type} debe tener lockedNote no vacío`);
  }
});

test('ningún título de aviso se repite', () => {
  const titles = Object.values(NOTICE_TYPES).map((entry) => entry.title.trim());
  assert.equal(new Set(titles).size, titles.length);
});
