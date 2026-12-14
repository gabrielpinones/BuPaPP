/// <reference types="node" />
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { JUSTIFICATION_WINDOW_MS, justificationDeadline, isJustificationOpen, validateJustification } from './justification.ts';

describe('justificationDeadline', () => {
  const scheduledEnd = '2024-06-01T10:00:00.000Z';
  const actualEndOlder = '2024-06-01T08:00:00.000Z';

  it('actualEnd null -> deadline equals scheduledEnd + 24 h exactly', () => {
    const shift = { scheduledEnd, actualEnd: null };
    const scheduledEndMs = Date.parse(scheduledEnd);
    const expected = scheduledEndMs + JUSTIFICATION_WINDOW_MS;
    assert.strictEqual(justificationDeadline(shift), expected);
  });

  it('actualEnd present (earlier) -> deadline equals actualEnd + 24 h', () => {
    const shift = { scheduledEnd, actualEnd: actualEndOlder };
    const actualEndMs = Date.parse(actualEndOlder);
    const expected = actualEndMs + JUSTIFICATION_WINDOW_MS;
    const result = justificationDeadline(shift);
    assert.strictEqual(result, expected);
    assert.strictEqual(result, Date.parse('2024-06-02T08:00:00.000Z'));
    assert.notStrictEqual(result, Date.parse('2024-06-02T10:00:00.000Z'));
  });
});

describe('isJustificationOpen', () => {
  const scheduledEnd = '2024-06-01T10:00:00.000Z';
  const actualEndEarly = '2024-06-01T08:00:00.000Z';
  const deadlineEarly = Date.parse('2024-06-02T08:00:00.000Z');
  const deadlineScheduled = Date.parse('2024-06-02T10:00:00.000Z');

  it('now === deadline -> true', () => {
    const shift = { scheduledEnd, actualEnd: null };
    assert.strictEqual(isJustificationOpen(shift, deadlineScheduled), true);
  });

  it('now === deadline + 1 -> false', () => {
    const shift = { scheduledEnd, actualEnd: null };
    assert.strictEqual(isJustificationOpen(shift, deadlineScheduled + 1), false);
  });

  it('now === scheduledEnd -> true', () => {
    const shift = { scheduledEnd, actualEnd: null };
    assert.strictEqual(isJustificationOpen(shift, Date.parse(scheduledEnd)), true);
  });

  it('actualEnd earlier, now === actualEnd + 24 h + 1 ms -> false; scheduledEnd + 24 h still future', () => {
    const shift = { scheduledEnd, actualEnd: actualEndEarly };
    const now = deadlineEarly + 1;
    assert.strictEqual(isJustificationOpen(shift, now), false);
    assert.strictEqual(now < deadlineScheduled, true);
  });

  it('actualEnd earlier, now === actualEnd + 24 h -> true', () => {
    const shift = { scheduledEnd, actualEnd: actualEndEarly };
    assert.strictEqual(isJustificationOpen(shift, deadlineEarly), true);
  });
});

describe('validateJustification', () => {
  it('"" -> string message', () => {
    const result = validateJustification('');
    assert.strictEqual(typeof result, 'string');
    assert.strictEqual(result, 'Escribe el motivo del atraso.');
  });

  it('"   " -> same message', () => {
    const result = validateJustification('   ');
    assert.strictEqual(typeof result, 'string');
    assert.strictEqual(result, 'Escribe el motivo del atraso.');
  });

  it('" " + "a".repeat(2000) + " " -> null (trimmed length 2000)', () => {
    const input = ' ' + 'a'.repeat(2000) + ' ';
    const result = validateJustification(input);
    assert.strictEqual(result, null);
    assert.strictEqual(input.trim().length, 2000);
  });

  it('"a".repeat(2001) -> string message exact', () => {
    const input = 'a'.repeat(2001);
    const result = validateJustification(input);
    assert.strictEqual(typeof result, 'string');
    assert.strictEqual(result, 'El motivo admite hasta 2000 caracteres.');
  });

  it('"Motivo normal." -> null', () => {
    const result = validateJustification('Motivo normal.');
    assert.strictEqual(result, null);
  });
});
