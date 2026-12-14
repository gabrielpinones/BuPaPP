/// <reference types="node" />
import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { VehicleRow, VehicleStatus } from '@/services/admin';
import type { DriverRow } from '@/services/admin/drivers';

import { driverOptions, vehicleOptions } from './pickerRules.ts';

const driver = (driverId: number, name: string, accountStatus = 'ACTIVE'): DriverRow => ({
  driverId,
  rut: '1-9',
  name,
  email: `${driverId}@x.cl`,
  phone: null,
  accountStatus,
  twoFactorEnabled: false,
});

const vehicle = (id: number, status: VehicleStatus = 'OPERATIONAL'): VehicleRow => ({
  id,
  identifier: `B-${id}`,
  licensePlate: `PL${id}`,
  capacity: 40,
  linkCode: 'X',
  status,
  isEnabled: true,
});

test('driverOptions: filters disabled drivers', () => {
  const rows = [driver(1, 'Ana'), driver(2, 'Beto', 'DISABLED')];
  assert.deepEqual(driverOptions(rows, null), [{ id: 1, label: 'Ana' }]);
});

test('driverOptions: keeps selected disabled driver with suffix', () => {
  const rows = [driver(1, 'Ana'), driver(2, 'Beto', 'DISABLED')];
  assert.deepEqual(driverOptions(rows, 2), [
    { id: 1, label: 'Ana' },
    { id: 2, label: 'Beto · deshabilitado' },
  ]);
});

test('driverOptions: sorts in Spanish', () => {
  const rows = [driver(1, 'Zoe'), driver(2, 'ñandú'), driver(3, 'Álvaro')];
  assert.deepEqual(
    driverOptions(rows, null).map((o) => o.label),
    ['Álvaro', 'ñandú', 'Zoe'],
  );
});

test('driverOptions: empty list', () => {
  assert.deepEqual(driverOptions([], null), []);
});

test('vehicleOptions: selected vehicle in maintenance shows status suffix', () => {
  const rows = [vehicle(1), vehicle(2, 'MAINTENANCE')];
  assert.deepEqual(vehicleOptions(rows, 2), [
    { id: 1, label: 'B-1 · PL1' },
    { id: 2, label: 'B-2 · PL2 · En mantenimiento' },
  ]);
});

test('vehicleOptions: same vehicle unselected is omitted', () => {
  const rows = [vehicle(1), vehicle(2, 'MAINTENANCE')];
  assert.deepEqual(vehicleOptions(rows, null), [{ id: 1, label: 'B-1 · PL1' }]);
});

test('vehicleOptions: exclude wins over selected', () => {
  const rows = [vehicle(1), vehicle(2)];
  assert.deepEqual(vehicleOptions(rows, 2, 2), [{ id: 1, label: 'B-1 · PL1' }]);
});

test('vehicleOptions: keeps input order and empty list', () => {
  const rows = [vehicle(3), vehicle(1, 'OPERATIONAL_WITH_OBSERVATIONS')];
  assert.deepEqual(
    vehicleOptions(rows, null).map((o) => o.id),
    [3, 1],
  );
  assert.deepEqual(vehicleOptions([], null), []);
});
