/// <reference types="node" />
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mergeUnique, pagesToFetch } from './pagedRules.ts';

test('pagesToFetch: sin desfase pide solo la siguiente', () => {
  assert.deepEqual(pagesToFetch(1, false), [2]);
  assert.deepEqual(pagesToFetch(3, false), [4]);
});

test('pagesToFetch: con desfase pide la actual y la siguiente', () => {
  assert.deepEqual(pagesToFetch(1, true), [1, 2]);
  assert.deepEqual(pagesToFetch(3, true), [3, 4]);
});

const byId = (x: { id: number }) => x.id;

test('mergeUnique: descarta repetidas de prev y conserva el orden', () => {
  const prev = [{ id: 1 }, { id: 2 }];
  const incoming = [{ id: 2 }, { id: 3 }, { id: 0 }];
  assert.deepEqual(mergeUnique(prev, incoming, byId), [{ id: 1 }, { id: 2 }, { id: 3 }, { id: 0 }]);
});

test('mergeUnique: descarta repetidas dentro de incoming', () => {
  const merged = mergeUnique([{ id: 1 }], [{ id: 5 }, { id: 5 }, { id: 4 }], byId);
  assert.deepEqual(merged, [{ id: 1 }, { id: 5 }, { id: 4 }]);
});

test('mergeUnique: no muta las entradas', () => {
  const prev = [{ id: 1 }];
  const incoming = [{ id: 1 }, { id: 2 }];
  mergeUnique(prev, incoming, byId);
  assert.deepEqual(prev, [{ id: 1 }]);
  assert.deepEqual(incoming, [{ id: 1 }, { id: 2 }]);
});

test('mergeUnique: arreglos vacíos', () => {
  assert.deepEqual(mergeUnique([], [], byId), []);
  assert.deepEqual(mergeUnique([{ id: 1 }], [], byId), [{ id: 1 }]);
  assert.deepEqual(mergeUnique([], [{ id: 1 }, { id: 1 }], byId), [{ id: 1 }]);
});
