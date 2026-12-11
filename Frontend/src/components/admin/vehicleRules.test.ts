/// <reference types="node" />

import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { VehicleStatus } from '@/services/admin';

import {
  IDENTIFIER_MAX,
  PLATE_MAX,
  CAPACITY_MAX,
  PLATE_MIN,
  normalizePlate,
  validateVehicleForm,
  statusActions,
} from './vehicleRules.ts';

test('normalizePlate', () => {
  assert.strictEqual(normalizePlate('bk-dx 42'), 'BKDX42');
  assert.strictEqual(normalizePlate('BKDX42'), 'BKDX42');
  assert.strictEqual(normalizePlate('B.K-D.X42'), 'BKDX42');
  assert.strictEqual(normalizePlate('BK DX-42.'), 'BKDX42');
  assert.strictEqual(normalizePlate('b k 4 2'), 'BK42');
});

test('validateVehicleForm valid input', () => {
  const input = {
    identifier: 'V07',
    licensePlate: 'BKDX42',
    capacity: '40',
  };

  assert.deepEqual(validateVehicleForm(input), {});
});

test('validateVehicleForm identifier empty', () => {
  const input = {
    identifier: '',
    licensePlate: 'BKDX42',
    capacity: '40',
  };

  assert.deepEqual(validateVehicleForm(input), { identifier: 'Escribe el número interno.' });
});

test('validateVehicleForm identifier only spaces', () => {
  const input = {
    identifier: '   ',
    licensePlate: 'BKDX42',
    capacity: '40',
  };

  assert.deepEqual(validateVehicleForm(input), { identifier: 'Escribe el número interno.' });
});

test('validateVehicleForm identifier under max (20 chars)', () => {
  const input = {
    identifier: 'X'.repeat(20),
    licensePlate: 'BKDX42',
    capacity: '40',
  };

  assert.deepEqual(validateVehicleForm(input), {});
});

test('validateVehicleForm identifier exceeds max', () => {
  const input = {
    identifier: 'X'.repeat(IDENTIFIER_MAX + 1),
    licensePlate: 'BKDX42',
    capacity: '40',
  };

  assert.strictEqual(validateVehicleForm(input).identifier, `El número interno admite hasta ${IDENTIFIER_MAX} caracteres.`);
});

test('validateVehicleForm licensePlate too short', () => {
  const input = {
    identifier: 'V07',
    licensePlate: 'ABC',
    capacity: '40',
  };

  assert.strictEqual(validateVehicleForm(input).licensePlate, `La patente debe tener entre ${PLATE_MIN} y ${PLATE_MAX} caracteres.`);
});

test('validateVehicleForm licensePlate within range', () => {
  const input = {
    identifier: 'V07',
    licensePlate: 'BKDX42',
    capacity: '40',
  };

  assert.deepEqual(validateVehicleForm(input), {});
});

test('validateVehicleForm licensePlate at min', () => {
  assert.deepEqual(validateVehicleForm({ identifier: 'V07', licensePlate: 'ABCD', capacity: '40' }), {});
});

test('validateVehicleForm licensePlate at max', () => {
  const input = {
    identifier: 'V07',
    licensePlate: 'BKDX42XXXXXX',
    capacity: '40',
  };

  assert.deepEqual(validateVehicleForm(input), {});
});

test('validateVehicleForm licensePlate exceeds max', () => {
  const input = {
    identifier: 'V07',
    licensePlate: 'BKDX42XXXXXXX',
    capacity: '40',
  };

  assert.strictEqual(validateVehicleForm(input).licensePlate, `La patente debe tener entre ${PLATE_MIN} y ${PLATE_MAX} caracteres.`);
});

test('validateVehicleForm capacity zero', () => {
  const input = {
    identifier: 'V07',
    licensePlate: 'BKDX42',
    capacity: '0',
  };

  assert.deepEqual(validateVehicleForm(input), { capacity: `La capacidad debe ser un número entero entre 1 y ${CAPACITY_MAX}.` });
});

test('validateVehicleForm capacity over max', () => {
  const input = {
    identifier: 'V07',
    licensePlate: 'BKDX42',
    capacity: String(CAPACITY_MAX + 1),
  };

  assert.deepEqual(validateVehicleForm(input), { capacity: `La capacidad debe ser un número entero entre 1 y ${CAPACITY_MAX}.` });
});

test('validateVehicleForm capacity non-integer', () => {
  const input = {
    identifier: 'V07',
    licensePlate: 'BKDX42',
    capacity: '1.5',
  };

  assert.deepEqual(validateVehicleForm(input), { capacity: `La capacidad debe ser un número entero entre 1 y ${CAPACITY_MAX}.` });
});

test('validateVehicleForm capacity non-numeric', () => {
  const input = {
    identifier: 'V07',
    licensePlate: 'BKDX42',
    capacity: 'abc',
  };

  assert.deepEqual(validateVehicleForm(input), { capacity: `La capacidad debe ser un número entero entre 1 y ${CAPACITY_MAX}.` });
});

test('validateVehicleForm capacity empty', () => {
  const input = {
    identifier: 'V07',
    licensePlate: 'BKDX42',
    capacity: '',
  };

  assert.deepEqual(validateVehicleForm(input), { capacity: `La capacidad debe ser un número entero entre 1 y ${CAPACITY_MAX}.` });
});

test('validateVehicleForm capacity valid lower bound', () => {
  const input = {
    identifier: 'V07',
    licensePlate: 'BKDX42',
    capacity: '1',
  };

  assert.deepEqual(validateVehicleForm(input), {});
});

test('validateVehicleForm capacity valid upper bound', () => {
  const input = {
    identifier: 'V07',
    licensePlate: 'BKDX42',
    capacity: String(CAPACITY_MAX),
  };

  assert.deepEqual(validateVehicleForm(input), {});
});

test('validateVehicleForm valid capacity with spaces', () => {
  const input = {
    identifier: 'V07',
    licensePlate: 'BKDX42',
    capacity: ' 40 ',
  };

  assert.deepEqual(validateVehicleForm(input), {});
});

test('validateVehicleForm multiple invalid fields', () => {
  const input = {
    identifier: '',
    licensePlate: 'ABC',
    capacity: '',
  };

  const errors = validateVehicleForm(input);

  assert.strictEqual(errors.identifier, 'Escribe el número interno.');
  assert.strictEqual(errors.licensePlate, `La patente debe tener entre ${PLATE_MIN} y ${PLATE_MAX} caracteres.`);
  assert.strictEqual(errors.capacity, `La capacidad debe ser un número entero entre 1 y ${CAPACITY_MAX}.`);
});

test('statusActions MAINTENANCE', () => {
  const actions = statusActions('MAINTENANCE' as VehicleStatus);
  assert.deepEqual(actions, ['OPERATIONAL']);
});

test('statusActions OPERATIONAL', () => {
  const actions = statusActions('OPERATIONAL' as VehicleStatus);
  assert.deepEqual(actions, ['MAINTENANCE']);
});

test('statusActions OPERATIONAL_WITH_OBSERVATIONS', () => {
  const actions = statusActions('OPERATIONAL_WITH_OBSERVATIONS' as VehicleStatus);
  assert.deepEqual(actions, ['MAINTENANCE']);
});

test('statusActions OUT_OF_SERVICE', () => {
  const actions = statusActions('OUT_OF_SERVICE' as VehicleStatus);
  assert.deepEqual(actions, ['MAINTENANCE', 'OPERATIONAL']);
});

test('validateVehicleForm licensePlate counts characters after normalizing', () => {
  const message = `La patente debe tener entre ${PLATE_MIN} y ${PLATE_MAX} caracteres.`;
  assert.strictEqual(validateVehicleForm({ identifier: 'V07', licensePlate: 'ab-c', capacity: '40' }).licensePlate, message);
  assert.strictEqual(validateVehicleForm({ identifier: 'V07', licensePlate: '----', capacity: '40' }).licensePlate, message);
});

test('validateVehicleForm licensePlate max applies to the normalized value', () => {
  const message = `La patente debe tener entre ${PLATE_MIN} y ${PLATE_MAX} caracteres.`;
  assert.strictEqual(validateVehicleForm({ identifier: 'V07', licensePlate: 'ab-cd-12-ab-cd-12', capacity: '40' }).licensePlate, undefined);
  assert.strictEqual(validateVehicleForm({ identifier: 'V07', licensePlate: 'abcd-1234-abcd-5', capacity: '40' }).licensePlate, message);
});
