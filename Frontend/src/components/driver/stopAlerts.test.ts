/// <reference types="node" />
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import type { RequestStatusEvent, StopRequestedEvent } from '../../services/realtime.ts';
import { applyStopRequested, applyRequestStatus, stopsToAnnounce } from './stopAlerts.ts';
import type { StopAlert } from './stopAlerts.ts';

const snapshot = (list: unknown): object => JSON.parse(JSON.stringify(list));

describe('stopAlerts', () => {
  describe('applyStopRequested', () => {
    it('inserts into empty list', () => {
      const list: StopAlert[] = [];
      const event: StopRequestedEvent = { tripId: 1, requestId: 1, status: 'SENT', stop: { id: 100, code: 'A', name: 'Alto' } };

      const result = applyStopRequested(list, event);

      assert.equal(result.length, 1);
      assert.deepEqual(result[0], { requestId: 1, status: 'SENT', stop: { code: 'A', name: 'Alto' } });
      assert.deepEqual(snapshot(list), []);
    });

    it('repeated identical event returns same list reference', () => {
      const list: StopAlert[] = [{ requestId: 1, status: 'SENT', stop: { code: 'A', name: 'Alto' } }];
      const event: StopRequestedEvent = { tripId: 1, requestId: 1, status: 'SENT', stop: { id: 100, code: 'A', name: 'Alto' } };

      const result = applyStopRequested(list, event);

      assert.equal(result, list);
    });

    it('SENT then NEXT raises status to NEXT', () => {
      const list: StopAlert[] = [{ requestId: 1, status: 'SENT', stop: { code: 'A', name: 'Alto' } }];
      const event: StopRequestedEvent = { tripId: 1, requestId: 1, status: 'NEXT', stop: { id: 100, code: 'A', name: 'Alto' } };

      const result = applyStopRequested(list, event);

      assert.equal(result.length, 1);
      assert.deepEqual(result[0], { requestId: 1, status: 'NEXT', stop: { code: 'A', name: 'Alto' } });
    });

    it('NEXT then SENT stays NEXT', () => {
      const list: StopAlert[] = [{ requestId: 1, status: 'NEXT', stop: { code: 'A', name: 'Alto' } }];
      const event: StopRequestedEvent = { tripId: 1, requestId: 1, status: 'SENT', stop: { id: 100, code: 'A', name: 'Alto' } };

      const result = applyStopRequested(list, event);

      assert.equal(result.length, 1);
      assert.deepEqual(result[0], { requestId: 1, status: 'NEXT', stop: { code: 'A', name: 'Alto' } });
    });
  });

  describe('applyRequestStatus', () => {
    it('CLOSED removes the request', () => {
      const list: StopAlert[] = [{ requestId: 1, status: 'SENT', stop: { code: 'A', name: 'Alto' } }];
      const event: RequestStatusEvent = { tripId: 1, requestId: 1, status: 'CLOSED' };

      const result = applyRequestStatus(list, event);

      assert.equal(result.length, 0);
      assert.deepEqual(snapshot(list), [{ requestId: 1, status: 'SENT', stop: { code: 'A', name: 'Alto' } }]);
    });

    it('CLOSED for unknown request returns same reference', () => {
      const list: StopAlert[] = [{ requestId: 1, status: 'NEXT', stop: { code: 'A', name: 'Alto' } }];
      const event: RequestStatusEvent = { tripId: 1, requestId: 999, status: 'CLOSED' };

      const result = applyRequestStatus(list, event);

      assert.equal(result, list);
      assert.deepEqual(snapshot(list), [{ requestId: 1, status: 'NEXT', stop: { code: 'A', name: 'Alto' } }]);
    });

    it('NEXT raises an existing SENT', () => {
      const list: StopAlert[] = [{ requestId: 1, status: 'SENT', stop: { code: 'A', name: 'Alto' } }];
      const event: RequestStatusEvent = { tripId: 1, requestId: 1, status: 'NEXT' };

      const result = applyRequestStatus(list, event);

      assert.equal(result.length, 1);
      assert.deepEqual(result[0], { requestId: 1, status: 'NEXT', stop: { code: 'A', name: 'Alto' } });
    });

    it('NEXT for unknown request with stop adds as NEXT', () => {
      const list: StopAlert[] = [];
      const event: RequestStatusEvent = { tripId: 1, requestId: 999, status: 'NEXT', stop: { code: 'B', name: 'Bajo' } };

      const result = applyRequestStatus(list, event);

      assert.equal(result.length, 1);
      assert.deepEqual(result[0], { requestId: 999, status: 'NEXT', stop: { code: 'B', name: 'Bajo' } });
    });

    it('NEXT for unknown request without stop returns same reference', () => {
      const list: StopAlert[] = [{ requestId: 1, status: 'NEXT', stop: { code: 'A', name: 'Alto' } }];
      const event: RequestStatusEvent = { tripId: 1, requestId: 999, status: 'NEXT' };

      const result = applyRequestStatus(list, event);

      assert.equal(result, list);
    });
  });

  describe('stopsToAnnounce', () => {
    it('two requests to same stop', () => {
      const list: StopAlert[] = [
        { requestId: 1, status: 'NEXT', stop: { code: 'A', name: 'Alto' } },
        { requestId: 2, status: 'SENT', stop: { code: 'A', name: 'Alto' } },
      ];

      const result = stopsToAnnounce(list);

      assert.equal(result.length, 1);
      assert.deepEqual(result[0], { code: 'A', name: 'Alto', requests: 2, next: true });
    });

    it('two requests to same stop with no NEXT keeps next false', () => {
      const list: StopAlert[] = [
        { requestId: 1, status: 'SENT', stop: { code: 'A', name: 'Alto' } },
        { requestId: 2, status: 'SENT', stop: { code: 'A', name: 'Alto' } },
      ];

      const result = stopsToAnnounce(list);

      assert.equal(result.length, 1);
      assert.deepEqual(result[0], { code: 'A', name: 'Alto', requests: 2, next: false });
    });

    it('requests to different stops keep arrival order', () => {
      const list: StopAlert[] = [
        { requestId: 1, status: 'SENT', stop: { code: 'A', name: 'Alto' } },
        { requestId: 2, status: 'SENT', stop: { code: 'B', name: 'Bajo' } },
        { requestId: 3, status: 'NEXT', stop: { code: 'C', name: 'Centro' } },
      ];

      const result = stopsToAnnounce(list);

      assert.equal(result.length, 3);
      assert.deepEqual(result[0], { code: 'A', name: 'Alto', requests: 1, next: false });
      assert.deepEqual(result[1], { code: 'B', name: 'Bajo', requests: 1, next: false });
      assert.deepEqual(result[2], { code: 'C', name: 'Centro', requests: 1, next: true });
    });

    it('empty list returns empty array', () => {
      const list: StopAlert[] = [];

      const result = stopsToAnnounce(list);

      assert.deepEqual(result, []);
    });
  });

  describe('immutability', () => {
    it('all functions should not mutate input list', () => {
      const initialList: StopAlert[] = [{ requestId: 1, status: 'SENT', stop: { code: 'A', name: 'Alto' } }];
      const snap = snapshot(initialList);

      applyStopRequested(initialList, { tripId: 1, requestId: 2, status: 'SENT', stop: { id: 101, code: 'B', name: 'Bajo' } });
      assert.deepEqual(initialList, snap);

      applyRequestStatus(initialList, { tripId: 1, requestId: 1, status: 'CLOSED' });
      assert.deepEqual(initialList, snap);

      stopsToAnnounce(initialList);
      assert.deepEqual(initialList, snap);
    });
  });
});
