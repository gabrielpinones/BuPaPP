/// <reference types="node" />
import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
  notificationPermissionCopy,
  toNotificationPlatform,
} from './notificationPermission.ts';

test('granted devuelve null en cualquier plataforma', () => {
  for (const platform of ['android', 'ios', 'web', 'other'] as const) {
    assert.equal(notificationPermissionCopy('granted', platform), null);
  }
});

test('blocked en Android entrega pasos de Ajustes → Apps y acción open-settings', () => {
  assert.deepEqual(notificationPermissionCopy('blocked', 'android'), {
    title: 'Tu teléfono bloquea los avisos de VoyBus',
    steps: [
      'Abre Ajustes',
      'Apps → VoyBus → Notificaciones',
      'Activa Permitir notificaciones',
    ],
    action: 'open-settings',
  });
});

test('blocked en iOS entrega pasos de Ajustes → VoyBus y acción open-settings', () => {
  assert.deepEqual(notificationPermissionCopy('blocked', 'ios'), {
    title: 'Tu teléfono bloquea los avisos de VoyBus',
    steps: ['Abre Ajustes', 'VoyBus → Notificaciones', 'Activa Permitir notificaciones'],
    action: 'open-settings',
  });
});

test('blocked en otra plataforma mantiene título y acción open-settings', () => {
  assert.deepEqual(notificationPermissionCopy('blocked', 'other'), {
    title: 'Tu teléfono bloquea los avisos de VoyBus',
    action: 'open-settings',
  });
});

test('undetermined ofrece activar avisos con acción request', () => {
  for (const platform of ['android', 'ios', 'other'] as const) {
    assert.deepEqual(notificationPermissionCopy('undetermined', platform), {
      title: 'Aún no activas los avisos en este teléfono',
      action: 'request',
    });
  }
});

test('unsupported en web explica que el navegador no recibe avisos push sin acción', () => {
  const copy = notificationPermissionCopy('unsupported', 'web');
  assert.deepEqual(copy, {
    title: 'En el navegador no llegan avisos push. Abre VoyBus en tu teléfono para recibirlos.',
  });
  assert.equal(copy?.action, undefined);
});

test('unsupported fuera de web informa que el dispositivo no recibe avisos push sin acción', () => {
  for (const platform of ['android', 'ios', 'other'] as const) {
    const copy = notificationPermissionCopy('unsupported', platform);
    assert.deepEqual(copy, {
      title: 'Este dispositivo no recibe avisos push.',
    });
    assert.equal(copy?.action, undefined);
  }
});

test('toNotificationPlatform normaliza Platform.OS', () => {
  assert.equal(toNotificationPlatform('android'), 'android');
  assert.equal(toNotificationPlatform('ios'), 'ios');
  assert.equal(toNotificationPlatform('web'), 'web');
  assert.equal(toNotificationPlatform('macos'), 'other');
  assert.equal(toNotificationPlatform('windows'), 'other');
});
