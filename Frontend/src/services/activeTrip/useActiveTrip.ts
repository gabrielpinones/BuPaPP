import { useIsFocused } from 'expo-router';
import { useEffect, useSyncExternalStore } from 'react';

import { useSession } from '@/services/session';

import { focusConsumer, mountConsumer } from './lifecycle';
import {
  bootSessionActiveTrip,
  dismissClosedTrip,
  getActiveTripSnapshot,
  getCurrentSessionKey,
  reloadActiveTrip,
  subscribeStore,
  unlinkActiveTrip,
} from './store';
import { IDLE_SNAPSHOT } from './tripReducers';

export function useActiveTrip() {
  const { status, user, guest } = useSession();
  const focused = useIsFocused();
  const snapshot = useSyncExternalStore(
    subscribeStore,
    getActiveTripSnapshot,
    getActiveTripSnapshot,
  );

  const sessionKey =
    status === 'user'
      ? `user:${user?.id ?? 'current'}`
      : status === 'guest'
        ? `guest:${guest?.guestSessionId ?? 'current'}`
        : null;

  useEffect(() => {
    if (status === 'restoring') return;
    void bootSessionActiveTrip(sessionKey);
  }, [status, sessionKey]);

  useEffect(() => mountConsumer(), []);

  useEffect(() => {
    if (!focused) return;
    return focusConsumer();
  }, [focused]);

  // Al cambiar de sesión, el almacén conserva el viaje anterior hasta que corre el efecto:
  // mientras tanto se muestra sin viaje.
  const visible = sessionKey === getCurrentSessionKey() ? snapshot : IDLE_SNAPSHOT;

  return {
    ...visible,
    reload: reloadActiveTrip,
    unlink: unlinkActiveTrip,
    dismissClosed: dismissClosedTrip,
  };
}
