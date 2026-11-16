import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';

import { setSessionExpiredHandler } from './api';
import {
  clearLocalSession, isAdmin, isDriver, loginUser, logoutUser, restoreSession,
  type User,
} from './authService';
import {
  endGuestSession, restoreGuestSession, startGuestSession,
  type GuestInfo,
} from './guestService';

export type SessionStatus = | 'restoring' | 'none' | 'guest' | 'user' | 'driver' | 'admin';

interface SessionValue {
  status: SessionStatus;
  user: User | null;
  guest: GuestInfo | null;
  notice: string | null;
  signIn: (email: string, password: string) => Promise<void>;
  continueAsGuest: () => Promise<void>;
  signOut: () => Promise<void>;
  clearNotice: () => void;
}

const SessionContext = createContext<SessionValue | null>(null);

export function SessionProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<SessionStatus>('restoring');
  const [user, setUser] = useState<User | null>(null);
  const [guest, setGuest] = useState<GuestInfo | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const applyUser = (next: User) => {
    setUser(next);
    setGuest(null);

    if (isAdmin(next)) {
      setStatus('admin');
    } else if (isDriver(next)) {
      setStatus('driver');
    } else {
      setStatus('user');
    }
  };
  const applyGuest = (info: GuestInfo) => {
    setUser(null);
    setGuest(info);
    setStatus('guest');
  };
  const applyNone = () => {
    setUser(null);
    setGuest(null);
    setStatus('none');
  };

  // Al abrir la app: primero la cuenta guardada y, si no hay, la sesion de invitado guardada.
  useEffect(() => {
    let active = true;
    (async () => {
      const restored = await restoreSession();
      if (!active) return;
      if (restored) {
        applyUser(restored.user);
        return;
      }
      const restoredGuest = await restoreGuestSession();
      if (!active) return;
      if (restoredGuest) applyGuest(restoredGuest);
      else applyNone();
    })();
    return () => {
      active = false;
    };
  }, []);

  // Cierre voluntario: revoca la sesion de cuenta en el backend.
  const signOut = useCallback(async () => {
    if (status === 'user' || status === 'driver' || status === 'admin') await logoutUser();
    await endGuestSession();
    applyNone();
  }, [status]);

  // Cierre solo local, para sesion expirada: no llama al backend y evita el bucle de 401.
  const expireSession = useCallback(async () => {
    await clearLocalSession();
    await endGuestSession();
    applyNone();
  }, []);

  // Se registra despues de restaurar, para que un token vencido al abrir la app no dispare este aviso.
  useEffect(() => {
    if (status === 'restoring') return;
    setSessionExpiredHandler(() => {
      setNotice(
        status === 'guest'
          ? 'Tu sesión de invitado expiró. Comienza una nueva para seguir.'
          : 'Tu sesión expiró. Inicia sesión nuevamente.'
      );
      void expireSession();
    });
    return () => setSessionExpiredHandler(null);
  }, [status, expireSession]);

  const signIn = useCallback(async (email: string, password: string) => {
    const { user: loggedUser } = await loginUser(email, password);
    await endGuestSession();
    setNotice(null);
    applyUser(loggedUser);
  }, []);

  const continueAsGuest = useCallback(async () => {
    const info = await startGuestSession();
    setNotice(null);
    applyGuest(info);
  }, []);

  const clearNotice = useCallback(() => setNotice(null), []);

  const value = useMemo(
    () => ({ status, user, guest, notice, signIn, continueAsGuest, signOut, clearNotice }),
    [status, user, guest, notice, signIn, continueAsGuest, signOut, clearNotice]
  );

  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export function useSession() {
  const context = useContext(SessionContext);
  if (!context) throw new Error('useSession debe usarse dentro de SessionProvider');
  return context;
}