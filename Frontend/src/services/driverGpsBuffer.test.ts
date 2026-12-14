/// <reference types="node" />
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { GPS_BATCH_MAX, pushReading, requeue, takeBatch, toLocationPayload } from './driverGpsBuffer.ts';
import type { GpsReading, LocationPayload } from './driverGpsBuffer.ts';

const p = (n: number): LocationPayload => ({
  latitude: n,
  longitude: n,
  recordedAt: new Date(n * 1000).toISOString(),
});
const range = (from: number, to: number) => Array.from({ length: to - from }, (_, i) => p(from + i));
const reading = (accuracy: number | null): GpsReading => ({
  latitude: -23.65,
  longitude: -70.4,
  accuracy,
  timestamp: 0,
});

describe('toLocationPayload', () => {
  it('descarta precisiones sobre 1000 m', () => {
    assert.equal(toLocationPayload(reading(1001)), null);
  });

  it('conserva la precisión de 1000 m', () => {
    assert.equal(toLocationPayload(reading(1000))?.accuracyM, 1000);
  });

  it('omite accuracyM sin precisión o con 0', () => {
    assert.equal('accuracyM' in (toLocationPayload(reading(null)) ?? {}), false);
    assert.equal('accuracyM' in (toLocationPayload(reading(0)) ?? {}), false);
  });

  it('copia coordenadas y fecha en ISO', () => {
    assert.deepEqual(toLocationPayload(reading(5)), {
      latitude: -23.65,
      longitude: -70.4,
      accuracyM: 5,
      recordedAt: '1970-01-01T00:00:00.000Z',
    });
  });
});

describe('takeBatch', () => {
  it('toma el tope del backend en orden', () => {
    const { batch, rest } = takeBatch(range(0, 250));
    assert.equal(GPS_BATCH_MAX, 100);
    assert.deepEqual(batch, range(0, 100));
    assert.deepEqual(rest, range(100, 250));
  });

  it('con menos lecturas que el tope deja el resto vacío', () => {
    assert.deepEqual(takeBatch(range(0, 3)), { batch: range(0, 3), rest: [] });
  });
});

describe('pushReading', () => {
  it('agrega al final', () => {
    assert.deepEqual(pushReading(range(0, 2), p(2)), range(0, 3));
  });

  it('con el buffer lleno descarta la lectura más vieja', () => {
    assert.deepEqual(pushReading(range(0, 3), p(3), 3), range(1, 4));
  });
});

describe('requeue', () => {
  it('devuelve el lote al frente', () => {
    assert.deepEqual(requeue(range(10, 12), range(0, 2)), [...range(0, 2), ...range(10, 12)]);
  });

  it('sobre el tope descarta las más viejas del frente', () => {
    assert.deepEqual(requeue(range(10, 13), range(0, 3), 4), [p(2), ...range(10, 13)]);
  });
});

describe('inmutabilidad', () => {
  it('no muta las entradas', () => {
    const buffer = range(0, 5);
    const batch = range(10, 12);
    const before = structuredClone(buffer);
    const batchBefore = structuredClone(batch);
    pushReading(buffer, p(5), 3);
    takeBatch(buffer, 2);
    requeue(buffer, batch, 4);
    assert.deepEqual(buffer, before);
    assert.deepEqual(batch, batchBefore);
  });
});
