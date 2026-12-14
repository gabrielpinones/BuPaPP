/// <reference types="node" />

import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
  ADMIN_NOTICE_FILTERS,
  adminNoticeTarget,
  adminNoticeTitle,
  noticeAccessibilityLabel,
  unreadCountText,
} from './adminNoticeRules.ts';

test('adminNoticeTitle: los 4 tipos del admin', () => {
  assert.equal(adminNoticeTitle('NEW_INCIDENT'), 'Nueva incidencia');
  assert.equal(adminNoticeTitle('VEHICLE_OUT_OF_SERVICE'), 'Vehículo fuera de servicio');
  assert.equal(adminNoticeTitle('LOCATION_STALE'), 'Ubicación atrasada');
  assert.equal(adminNoticeTitle('SHIFT_NOT_STARTED'), 'Turno sin iniciar');
});

test('adminNoticeTitle: tipo desconocido o vacío cae en Aviso', () => {
  assert.equal(adminNoticeTitle('OTHER'), 'Aviso');
  assert.equal(adminNoticeTitle(''), 'Aviso');
  assert.equal(adminNoticeTitle('toString'), 'Aviso');
  assert.equal(adminNoticeTitle('__proto__'), 'Aviso');
});

test('adminNoticeTarget: incident con relatedId válido', () => {
  assert.deepEqual(adminNoticeTarget({ relatedType: 'incident', relatedId: 7 }), {
    section: 'incidents',
    incidentId: 7,
  });
});

test('adminNoticeTarget: incident prefiere relatedId sobre payload', () => {
  assert.deepEqual(
    adminNoticeTarget({
      relatedType: 'incident',
      relatedId: 7,
      payload: { incidentId: 9 },
    }),
    { section: 'incidents', incidentId: 7 },
  );
});

test('adminNoticeTarget: incident sin relatedId usa payload.incidentId', () => {
  for (const relatedId of [null, 0, -3, 1.5]) {
    assert.deepEqual(
      adminNoticeTarget({
        relatedType: 'incident',
        relatedId,
        payload: { incidentId: 9 },
      }),
      { section: 'incidents', incidentId: 9 },
    );
  }
});

test('adminNoticeTarget: incident sin id utilizable devuelve null', () => {
  assert.equal(adminNoticeTarget({ relatedType: 'incident', relatedId: null }), null);
  assert.equal(adminNoticeTarget({ relatedType: 'incident', relatedId: 0, payload: {} }), null);
  assert.equal(
    adminNoticeTarget({
      relatedType: 'incident',
      relatedId: null,
      payload: { incidentId: 0 },
    }),
    null,
  );
  assert.equal(
    adminNoticeTarget({
      relatedType: 'incident',
      relatedId: null,
      payload: { incidentId: -1 },
    }),
    null,
  );
  assert.equal(
    adminNoticeTarget({
      relatedType: 'incident',
      relatedId: null,
      payload: { incidentId: 2.5 },
    }),
    null,
  );
  assert.equal(
    adminNoticeTarget({
      relatedType: 'incident',
      relatedId: null,
      payload: { incidentId: '4' },
    }),
    null,
  );
});

test('adminNoticeTarget: payload undefined, null o no objeto', () => {
  for (const payload of [undefined, null, 'x', 5, true, []]) {
    assert.equal(adminNoticeTarget({ relatedType: 'incident', relatedId: null, payload }), null);
  }
});

test('adminNoticeTarget: vehicle y shift no dependen del id', () => {
  assert.deepEqual(adminNoticeTarget({ relatedType: 'vehicle', relatedId: 3 }), {
    section: 'vehicles',
  });
  assert.deepEqual(adminNoticeTarget({ relatedType: 'vehicle', relatedId: null }), {
    section: 'vehicles',
  });
  assert.deepEqual(adminNoticeTarget({ relatedType: 'shift', relatedId: 3 }), {
    section: 'shifts',
  });
  assert.deepEqual(adminNoticeTarget({ relatedType: 'shift', relatedId: null }), {
    section: 'shifts',
  });
});

test('adminNoticeTarget: trip exige entero positivo', () => {
  assert.deepEqual(adminNoticeTarget({ relatedType: 'trip', relatedId: 12 }), {
    trip: 12,
  });
  for (const relatedId of [null, 0, -1, 1.2, Number.NaN]) {
    assert.equal(adminNoticeTarget({ relatedType: 'trip', relatedId }), null);
  }
});

test('adminNoticeTarget: otro tipo o null devuelve null', () => {
  assert.equal(adminNoticeTarget({ relatedType: 'line', relatedId: 1 }), null);
  assert.equal(adminNoticeTarget({ relatedType: 'zzz', relatedId: 1 }), null);
  assert.equal(adminNoticeTarget({ relatedType: '', relatedId: 1 }), null);
  assert.equal(adminNoticeTarget({ relatedType: null, relatedId: 1 }), null);
  assert.equal(
    adminNoticeTarget({
      relatedType: null,
      relatedId: null,
      payload: { incidentId: 4 },
    }),
    null,
  );
});

test('ADMIN_NOTICE_FILTERS: Todos y Sin leer', () => {
  assert.deepEqual(ADMIN_NOTICE_FILTERS, [
    { key: 'all', label: 'Todos' },
    { key: 'unread', label: 'Sin leer' },
  ]);
});

test('unreadCountText', () => {
  assert.equal(unreadCountText(0), 'Sin avisos nuevos');
  assert.equal(unreadCountText(1), '1 sin leer');
  assert.equal(unreadCountText(2), '2 sin leer');
  assert.equal(unreadCountText(120), '120 sin leer');
});

test('noticeAccessibilityLabel: sin leer antepone el estado', () => {
  assert.equal(
    noticeAccessibilityLabel(
      { type: 'NEW_INCIDENT', message: 'Falla en la unidad 12', readAt: null },
      'hace 5 min',
    ),
    'Sin leer. Nueva incidencia. Falla en la unidad 12. hace 5 min',
  );
});

test('noticeAccessibilityLabel: leído omite el estado', () => {
  assert.equal(
    noticeAccessibilityLabel(
      {
        type: 'LOCATION_STALE',
        message: 'Sin señal',
        readAt: '2026-12-10T10:00:00Z',
      },
      'ayer',
    ),
    'Ubicación atrasada. Sin señal. ayer',
  );
});

test('noticeAccessibilityLabel: no duplica el punto final del mensaje', () => {
  assert.equal(
    noticeAccessibilityLabel({ type: 'X', message: 'Revisar.', readAt: null }, 'ahora'),
    'Sin leer. Aviso. Revisar. ahora',
  );
});
