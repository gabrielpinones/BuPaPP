import { useEffect, useSyncExternalStore } from 'react';
import { AppState, Platform } from 'react-native';

import type { User } from '@/services/authService';
import type { GuestInfo } from '@/services/guestService';
import { getNotifications } from '@/services/notificationsService';
import { onRealtime, type NotificationNewEvent } from '@/services/realtime';
import { useSession, type SessionStatus } from '@/services/session';

let count = 0;
let activeSessionKey: string | null = null;
let generation = 0;
const seenRealtimeIds = new Set<number>();
const listeners = new Set<() => void>();

function emit() {
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function getSnapshot(): number {
  return count;
}

export function getSessionKey(
  status: SessionStatus,
  user: User | null,
  guest: GuestInfo | null,
): string | null {
  if (status === 'user' && user) return `user:${user.id}`;
  if (status === 'guest' && guest) return `guest:${guest.guestSessionId}`;
  if (status === 'admin' && user) return `admin:${user.id}`;
  return null;
}

export function useUnreadCount(): number {
  return useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
}

export function resetUnread(sessionKey: string | null): void {
  generation += 1;
  seenRealtimeIds.clear();
  activeSessionKey = sessionKey;
  if (count !== 0) {
    count = 0;
    emit();
  }
}

export function applyUnreadTotal(total: number): void {
  if (activeSessionKey === null) return;
  generation += 1;
  seenRealtimeIds.clear();
  const next = Math.max(0, total);
  if (count !== next) {
    count = next;
    emit();
  }
}

export function adjustUnread(delta: number): void {
  if (activeSessionKey === null || delta === 0) return;
  generation += 1;
  const next = Math.max(0, count + delta);
  if (count !== next) {
    count = next;
    emit();
  }
}

export function onRealtimeNotice(notice: NotificationNewEvent): void {
  if (activeSessionKey === null) return;
  if (notice.readAt !== null) return;
  if (seenRealtimeIds.has(notice.id)) return;
  seenRealtimeIds.add(notice.id);
  count += 1;
  emit();
}

export async function refreshUnreadCount(): Promise<void> {
  const sessionKey = activeSessionKey;
  if (sessionKey === null) return;
  const currentGen = generation;
  try {
    const res = await getNotifications({ unread: true, pageSize: 1 });
    if (generation !== currentGen || activeSessionKey !== sessionKey) return;
    seenRealtimeIds.clear();
    const next = Math.max(0, res.total);
    if (count !== next) {
      count = next;
      emit();
    }
  } catch {
    // Error silencioso: la pestaña Avisos muestra los errores al entrar en ella.
  }
}

export function useUnreadSync(): void {
  const { status, user, guest } = useSession();
  const sessionKey = getSessionKey(status, user, guest);

  useEffect(() => {
    resetUnread(sessionKey);
    if (!sessionKey) return;

    void refreshUnreadCount();
    const offRealtime = onRealtime('notification:new', onRealtimeNotice);

    if (Platform.OS === 'web') {
      const handleVisibility = () => {
        if (typeof document !== 'undefined' && document.visibilityState === 'visible') {
          void refreshUnreadCount();
        }
      };
      if (typeof document !== 'undefined') {
        document.addEventListener('visibilitychange', handleVisibility);
      }
      return () => {
        offRealtime();
        if (typeof document !== 'undefined') {
          document.removeEventListener('visibilitychange', handleVisibility);
        }
        resetUnread(null);
      };
    }

    const sub = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'active') {
        void refreshUnreadCount();
      }
    });

    return () => {
      offRealtime();
      sub.remove();
      resetUnread(null);
    };
  }, [sessionKey]);
}
