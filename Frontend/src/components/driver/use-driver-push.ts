import { useRouter } from 'expo-router';
import { useEffect } from 'react';

import '@/components/passenger/session-cleanup';
import { markNotificationRead } from '@/services/notificationsService';
import { registerForPush, subscribeToPushTaps } from '@/services/pushService';
import { useSession } from '@/services/session';

// Push del conductor: registra el dispositivo una vez por sesión y vuelve a DriverView al tocar un aviso.
// En web registerForPush responde skipped y subscribeToPushTaps no suscribe.
export function useDriverPush() {
  const router = useRouter();
  const { status, user } = useSession();
  const userId = status === 'driver' ? (user?.id ?? null) : null;

  useEffect(() => {
    if (userId === null) return;
    registerForPush().catch(() => {});
  }, [userId]);

  useEffect(() => {
    if (userId === null) return;
    return subscribeToPushTaps((data) => {
      router.navigate('/(driver)/DriverView');
      if (data.notificationId !== undefined) {
        markNotificationRead(data.notificationId).catch(() => {});
      }
    });
  }, [router, userId]);
}
