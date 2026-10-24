import { Expo } from 'expo-server-sdk';
import { env } from '../../config/env.js';

// Proveedor de Expo Push Service (C02). Aislado como RoutingProvider y el SMS
// simulado para poder reemplazarlo en las pruebas. Sin EXPO_ACCESS_TOKEN el
// servicio de Expo sigue funcionando (el token solo es obligatorio si la
// seguridad mejorada está activa en el proyecto).
//
// En Android el push no funciona en Expo Go desde el SDK 53: hace falta un
// development build con credenciales FCM. Mientras tanto los avisos siguen
// dentro de la app (tabla notifications y Socket.IO).

export class PushProvider {
  constructor({ accessToken = env.EXPO_ACCESS_TOKEN, client } = {}) {
    this.expo = client ?? new Expo({ accessToken });
  }

  static isValidToken(token) {
    return Expo.isExpoPushToken(token);
  }

  // Envía los mensajes en los lotes que exige Expo y devuelve un ticket por
  // mensaje, en el mismo orden: { status: 'ok' } o { status: 'error', error }.
  async send(messages) {
    const tickets = [];
    for (const chunk of this.expo.chunkPushNotifications(messages)) {
      const chunkTickets = await this.expo.sendPushNotificationsAsync(chunk);
      for (const ticket of chunkTickets) {
        tickets.push(
          ticket.status === 'ok'
            ? { status: 'ok' }
            : { status: 'error', error: ticket.details?.error ?? 'Unknown' },
        );
      }
    }
    return tickets;
  }
}

let provider = null;

export function getPushProvider() {
  provider ??= new PushProvider();
  return provider;
}

// Permite a las pruebas inyectar un proveedor simulado.
export function setPushProvider(next) {
  provider = next;
}
