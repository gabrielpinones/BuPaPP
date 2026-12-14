import type { NotificationPermissionStatus } from '@/services/pushService';

export type { NotificationPermissionStatus };

export type NotificationPermissionPlatform = 'android' | 'ios' | 'web' | 'other';

export type NotificationPermissionAction = 'open-settings' | 'request';

export interface NotificationPermissionCopy {
  title: string;
  steps?: string[];
  action?: NotificationPermissionAction;
}

export function toNotificationPlatform(os: string): NotificationPermissionPlatform {
  if (os === 'android' || os === 'ios' || os === 'web') return os;
  return 'other';
}

export function notificationPermissionCopy(
  status: NotificationPermissionStatus,
  platform: NotificationPermissionPlatform,
): NotificationPermissionCopy | null {
  switch (status) {
    case 'granted':
      return null;
    case 'blocked':
      if (platform === 'android') {
        return {
          title: 'Tu teléfono bloquea los avisos de VoyBus',
          steps: [
            'Abre Ajustes',
            'Apps → VoyBus → Notificaciones',
            'Activa Permitir notificaciones',
          ],
          action: 'open-settings',
        };
      }
      if (platform === 'ios') {
        return {
          title: 'Tu teléfono bloquea los avisos de VoyBus',
          steps: ['Abre Ajustes', 'VoyBus → Notificaciones', 'Activa Permitir notificaciones'],
          action: 'open-settings',
        };
      }
      return {
        title: 'Tu teléfono bloquea los avisos de VoyBus',
        action: 'open-settings',
      };
    case 'undetermined':
      return {
        title: 'Aún no activas los avisos en este teléfono',
        action: 'request',
      };
    case 'unsupported':
      if (platform === 'web') {
        return {
          title: 'En el navegador no llegan avisos push. Abre VoyBus en tu teléfono para recibirlos.',
        };
      }
      return {
        title: 'Este dispositivo no recibe avisos push.',
      };
  }
}
