import { useRouter } from 'expo-router';
import { useEffect, useRef } from 'react';

import { refreshUnreadCount } from '@/components/notices';
import { markNotificationRead } from '@/services/notificationsService';
import { registerForPush, subscribeToPushTaps } from '@/services/pushService';
import { useSession } from '@/services/session';

import { adminNoticeTarget, type AdminNoticeTarget } from './adminNoticeRules';

// Push del admin: registra el dispositivo una vez por sesión y lleva cada toque a su destino.
// En web registerForPush responde skipped y subscribeToPushTaps no suscribe.
export function useAdminPush(onTap: (target: AdminNoticeTarget) => void) {
  const router = useRouter();
  const { user } = useSession();
  const userId = user?.id ?? null;
  // AdminView pasa una función nueva en cada render: no puede ser dependencia de la suscripción.
  const onTapRef = useRef(onTap);
  useEffect(() => {
    onTapRef.current = onTap;
  }, [onTap]);

  useEffect(() => {
    if (userId === null) return;
    registerForPush().catch(() => {});
  }, [userId]);

  useEffect(
    () =>
      subscribeToPushTaps((data) => {
        router.navigate('/(admin)/AdminView');
        if (data.notificationId !== undefined) {
          // El contador se relee del servidor: el aviso pudo estar ya leído.
          markNotificationRead(data.notificationId)
            .then(() => refreshUnreadCount())
            .catch(() => {});
        }
        onTapRef.current(
          adminNoticeTarget({
            relatedType: data.relatedType ?? null,
            relatedId: data.relatedId ?? null,
          }),
        );
      }),
    [router],
  );
}
