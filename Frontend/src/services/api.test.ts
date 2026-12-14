/// <reference types="node" />
import { test } from 'node:test';
import assert from 'node:assert/strict';

import { fetchAllPages, type Paged } from './api.ts';

const page = (items: number[], pageNumber: number, total: number): Paged<number> => ({
  items,
  page: pageNumber,
  pageSize: 2,
  total,
});

test('fetchAllPages: single page', async () => {
  const calls: number[] = [];
  const result = await fetchAllPages(async (p) => {
    calls.push(p);
    return page([1, 2], p, 2);
  });
  assert.deepEqual(result, [1, 2]);
  assert.deepEqual(calls, [1]);
});

test('fetchAllPages: three pages concatenated in order', async () => {
  const data = [[1, 2], [3, 4], [5]];
  const calls: number[] = [];
  const result = await fetchAllPages(async (p) => {
    calls.push(p);
    return page(data[p - 1], p, 5);
  });
  assert.deepEqual(result, [1, 2, 3, 4, 5]);
  assert.deepEqual(calls, [1, 2, 3]);
});

test('fetchAllPages: stops at maxPages', async () => {
  const calls: number[] = [];
  const result = await fetchAllPages(async (p) => {
    calls.push(p);
    return page([p], p, 100);
  }, 3);
  assert.deepEqual(result, [1, 2, 3]);
  assert.deepEqual(calls, [1, 2, 3]);
});

test('fetchAllPages: stops on empty page even if total is larger', async () => {
  const calls: number[] = [];
  const result = await fetchAllPages(async (p) => {
    calls.push(p);
    return page(p === 1 ? [1, 2] : [], p, 10);
  });
  assert.deepEqual(result, [1, 2]);
  assert.deepEqual(calls, [1, 2]);
});

test('fetchAllPages: error on second page rejects', async () => {
  await assert.rejects(
    fetchAllPages(async (p) => {
      if (p === 2) throw new Error('boom');
      return page([1, 2], p, 6);
    }),
    /boom/,
  );
});
