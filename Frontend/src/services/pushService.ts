import Constants, { ExecutionEnvironment } from 'expo-constants';
import * as Device from 'expo-device';
import { Platform } from 'react-native';

import { registerPushToken, type PushPlatform } from './notificationsService';

export type RegisterForPushResult =
  | { status: 'registered'; token: string }
  | { status: 'skipped'; reason: string };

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
  }

  const { data: token } = await Notifications.getExpoPushTokenAsync({ projectId });
  const pushPlatform: PushPlatform = Platform.OS === 'android' ? 'ANDROID' : 'IOS';
  await registerPushToken(token, pushPlatform);

  return { status: 'registered', token };
}
