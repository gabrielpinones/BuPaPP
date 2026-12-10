/// <reference types="node" />

import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
  SETTINGS_LIMITS,
  parseWhole,
  settingsErrors,
  settingsChanges,
  settingsToForm,
  serverFieldErrors,
} from './settingsRules.ts';

const ok = { toleranceMinutes: '5', staleLocationSeconds: '30', lostLocationSeconds: '90' };
const current = { toleranceMinutes: 5, staleLocationSeconds: 30, lostLocationSeconds: 90 };

test('parseWhole', () => {
  assert.strictEqual(parseWhole('7'), 7);
  assert.strictEqual(parseWhole(' 7 '), 7);
  assert.strictEqual(parseWhole('7.5'), null);
  assert.strictEqual(parseWhole('7,5'), null);
  assert.strictEqual(parseWhole('-1'), -1);
  assert.strictEqual(parseWhole('-'), null);
  assert.strictEqual(parseWhole(''), null);
  assert.strictEqual(parseWhole('abc'), null);
});

test('settingsErrors valid', () => {
  assert.deepEqual(settingsErrors(ok), {});
});

const messages = {
  toleranceMinutes: 'Entre 0 y 60 minutos.',
  staleLocationSeconds: 'Entre 5 y 300 segundos.',
  lostLocationSeconds: 'Entre 10 y 600 segundos.',
} as const;

for (const field of Object.keys(SETTINGS_LIMITS) as (keyof typeof SETTINGS_LIMITS)[]) {
  const { min, max } = SETTINGS_LIMITS[field];
  test(`settingsErrors limits ${field}`, () => {
    const withValue = (v: string) => ({ ...ok, staleLocationSeconds: '5', lostLocationSeconds: '10', [field]: v });
    assert.strictEqual(settingsErrors(withValue(String(min)))[field], undefined);
    assert.strictEqual(settingsErrors(withValue(String(max)))[field], undefined);
    assert.strictEqual(settingsErrors(withValue(String(min - 1)))[field], messages[field]);
    assert.strictEqual(settingsErrors(withValue(String(max + 1)))[field], messages[field]);
  });

  test(`settingsErrors non-integer ${field}`, () => {
    assert.strictEqual(settingsErrors({ ...ok, [field]: '1.5' })[field], 'Escribe un número entero.');
    assert.strictEqual(settingsErrors({ ...ok, [field]: '' })[field], 'Escribe un número entero.');
  });
}

test('settingsErrors lost <= stale', () => {
  const eq = settingsErrors({ ...ok, staleLocationSeconds: '40', lostLocationSeconds: '40' });
  assert.strictEqual(eq.lostLocationSeconds, 'Debe ser mayor que la ubicación atrasada (40 s).');
  const lt = settingsErrors({ ...ok, staleLocationSeconds: '40', lostLocationSeconds: '20' });
  assert.strictEqual(lt.lostLocationSeconds, 'Debe ser mayor que la ubicación atrasada (40 s).');
});

test('settingsErrors invalid lost skips order error', () => {
  const e = settingsErrors({ ...ok, staleLocationSeconds: '40', lostLocationSeconds: '5' });
  assert.strictEqual(e.lostLocationSeconds, messages.lostLocationSeconds);
});

test('staleLocationSeconds inválido y lost válido: sin error de orden', () => {
  const e = settingsErrors({ ...ok, staleLocationSeconds: '700', lostLocationSeconds: '20' });
  assert.strictEqual(e.staleLocationSeconds, messages.staleLocationSeconds);
  assert.strictEqual(e.lostLocationSeconds, undefined);
});

test('settingsChanges', () => {
  assert.deepEqual(settingsChanges(ok, current), {});
  assert.deepEqual(settingsChanges({ ...ok, toleranceMinutes: '10' }, current), { toleranceMinutes: 10 });
  assert.deepEqual(
    settingsChanges({ toleranceMinutes: '0', staleLocationSeconds: '31', lostLocationSeconds: '90' }, current),
    { toleranceMinutes: 0, staleLocationSeconds: 31 },
  );
});

test('settingsToForm', () => {
  assert.deepEqual(settingsToForm(current), ok);
});

test('serverFieldErrors: maps known paths, first message wins', () => {
  assert.deepStrictEqual(
    serverFieldErrors([
      { path: 'toleranceMinutes', message: 'Muy alto' },
      { path: 'toleranceMinutes', message: 'Otro' },
      { path: 'lostLocationSeconds', message: 'Debe ser mayor' },
    ]),
    { toleranceMinutes: 'Muy alto', lostLocationSeconds: 'Debe ser mayor' },
  );
});

test('serverFieldErrors: ignores unknown or empty path and malformed entries', () => {
  assert.deepStrictEqual(
    serverFieldErrors([
      { path: 'otro', message: 'x' },
      { path: '', message: 'x' },
      { message: 'x' },
      { path: 'toleranceMinutes' },
      { path: 'toleranceMinutes', message: 5 },
      null,
      'x',
      7,
    ]),
    {},
  );
});

test('serverFieldErrors: non-array details', () => {
  assert.deepStrictEqual(serverFieldErrors(undefined), {});
  assert.deepStrictEqual(serverFieldErrors(null), {});
  assert.deepStrictEqual(serverFieldErrors({ path: 'toleranceMinutes', message: 'x' }), {});
});
