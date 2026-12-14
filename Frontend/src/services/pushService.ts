import Constants, { ExecutionEnvironment } from 'expo-constants';
import * as Device from 'expo-device';
import { Platform } from 'react-native';

import { registerPushToken, type PushPlatform } from './notificationsService';
import { foregroundPresentation } from './pushPresentation';

export type RegisterForPushResult =
  | { status: 'registered'; token: string }
  | { status: 'skipped'; reason: string };

export type NotificationPermissionStatus = 'granted' | 'blocked' | 'undetermined' | 'unsupported';

export interface NotificationPermissionState {
  status: NotificationPermissionStatus;
}

export interface PushTapData {
  notificationId?: number;
  relatedType?: string;
  relatedId?: number;
  type?: string;
}

let registeredPushToken: string | null = null;
const handledResponseIds = new Set<string>();

export function takeRegisteredPushToken(): string | null {
  const token = registeredPushToken;
  registeredPushToken = null;
  return token;
}

function isPushEnvironmentSupported(): boolean {
  if (Platform.OS === 'web') return false;
  if (Platform.OS !== 'android' && Platform.OS !== 'ios') return false;
  if (Platform.OS === 'android' && Constants.executionEnvironment === ExecutionEnvironment.StoreClient) {
    return false;
  }
  return Device.isDevice;
}

export async function getNotificationPermissionState(): Promise<NotificationPermissionState> {
  if (!isPushEnvironmentSupported()) {
    return { status: 'unsupported' };
  }

  const Notifications = await import('expo-notifications');
  const permissions = await Notifications.getPermissionsAsync();

  if (
    permissions.granted ||
    permissions.ios?.status === Notifications.IosAuthorizationStatus.PROVISIONAL
  ) {
    return { status: 'granted' };
  }

  if (
    !permissions.canAskAgain ||
    String(permissions.status) === 'denied' ||
    permissions.ios?.status === Notifications.IosAuthorizationStatus.DENIED
  ) {
    return { status: 'blocked' };
  }

  return { status: 'undetermined' };
}

function finiteNumber(value: unknown): number | undefined {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string' && value.trim() !== '') {
    const parsed = Number(value);
    if (Number.isFinite(parsed)) return parsed;
  }
  return undefined;
}

function parseTapData(raw: Record<string, unknown> | undefined): PushTapData {
  if (!raw || typeof raw !== 'object') return {};
  const data: PushTapData = {};
  const notificationId = finiteNumber(raw.notificationId);
  if (notificationId !== undefined) data.notificationId = notificationId;
  if (typeof raw.relatedType === 'string' && raw.relatedType) {
    data.relatedType = raw.relatedType;
  }
  const relatedId = finiteNumber(raw.relatedId);
  if (relatedId !== undefined) data.relatedId = relatedId;
  if (typeof raw.type === 'string' && raw.type) {
    data.type = raw.type;
  }
  return data;
}

// Registra el dispositivo para push; evita importar expo-notifications en Expo Go Android.
export async function registerForPush(): Promise<RegisterForPushResult> {
  if (Platform.OS === 'web') {
    return {
      status: 'skipped',
      reason: 'Las notificaciones push no funcionan en el navegador. Abre la app en tu teléfono para recibir avisos.',
    };
  }

  if (Platform.OS !== 'android' && Platform.OS !== 'ios') {
    return {
      status: 'skipped',
      reason: 'Este dispositivo no admite notificaciones push.',
    };
  }

  if (Platform.OS === 'android' && Constants.executionEnvironment === ExecutionEnvironment.StoreClient) {
    return {
      status: 'skipped',
      reason: 'Expo Go en Android no admite notificaciones push. Usa una compilación de desarrollo o la app instalada para recibir avisos.',
    };
  }

  if (!Device.isDevice) {
    return {
      status: 'skipped',
      reason: 'Este simulador no recibe notificaciones push. Prueba en un teléfono físico.',
    };
  }

  const projectId: unknown =
    Constants.expoConfig?.extra?.eas?.projectId ?? Constants.easConfig?.projectId;
  if (typeof projectId !== 'string' || !projectId) {
    return {
      status: 'skipped',
      reason: 'Falta configurar el identificador del proyecto para activar las notificaciones push.',
    };
  }

  // Importación dinámica para no disparar la auto-registración de expo-notifications al cargar en Expo Go Android.
  const Notifications = await import('expo-notifications');

  const isGranted = (perm: Awaited<ReturnType<typeof Notifications.getPermissionsAsync>>) =>
    perm.granted || perm.ios?.status === Notifications.IosAuthorizationStatus.PROVISIONAL;

  let permissions = await Notifications.getPermissionsAsync();
  if (!isGranted(permissions)) {
    permissions = await Notifications.requestPermissionsAsync();
  }
  if (!isGranted(permissions)) {
    return {
      status: 'skipped',
      reason: 'No diste permiso para mostrar notificaciones. Actívalas en los ajustes del teléfono para recibir avisos de tu viaje.',
    };
  }

  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync('default', {
      name: 'Notificaciones',
      importance: Notifications.AndroidImportance.DEFAULT,
    });
    await Notifications.setNotificationChannelAsync('stop-alerts', {
      name: 'Alertas de parada',
      importance: Notifications.AndroidImportance.HIGH,
      sound: 'default',
      vibrationPattern: [0, 250, 150, 250],
    });
  }

  const { data: token } = await Notifications.getExpoPushTokenAsync({ projectId });
  const pushPlatform: PushPlatform = Platform.OS === 'android' ? 'ANDROID' : 'IOS';
  await registerPushToken(token, pushPlatform);
  registeredPushToken = token;

  return { status: 'registered', token };
}

export function subscribeToPushTaps(onTap: (data: PushTapData) => void): () => void {
  if (!isPushEnvironmentSupported()) return () => {};

  let cancelled = false;
  let subscription: { remove: () => void } | null = null;

  void (async () => {
    const Notifications = await import('expo-notifications');
    if (cancelled) return;

    Notifications.setNotificationHandler({
      handleNotification: async (notification) =>
        foregroundPresentation(notification.request.content.data?.type),
    });

    const handleResponse = (response: {
      notification: {
        request: {
          identifier: string;
          content: { data?: Record<string, unknown> };
        };
      };
    }) => {
      if (cancelled) return;
      const id = response.notification.request.identifier;
      if (id) {
        if (handledResponseIds.has(id)) return;
        handledResponseIds.add(id);
      }
      onTap(parseTapData(response.notification.request.content.data));
    };

    subscription = Notifications.addNotificationResponseReceivedListener(handleResponse);

    const lastResponse = Notifications.getLastNotificationResponse();
    if (lastResponse) {
      handleResponse(lastResponse);
      Notifications.clearLastNotificationResponse();
    }
  })().catch(() => {});

  return () => {
    cancelled = true;
    subscription?.remove();
    subscription = null;
  };
}
