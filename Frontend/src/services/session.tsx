import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';

import { ApiError, setSessionExpiredHandler } from './api';
import {
  clearLocalSession,
  completeTwoFactorLogin,
  getCurrentUser,
  isAdmin,
  isDriver,
  loginUser,
  logoutUser,
  restoreSession,
  type LoginResult,
  type User,
} from './authService';
import {
  endGuestSession,
  restoreGuestSession,
  startGuestSession,
  type GuestInfo,
} from './guestService';
import { connectRealtime, disconnectRealtime } from './realtime';

export type SessionStatus = 'restoring' | 'none' | 'guest' | 'user' | 'driver' | 'admin';

export interface PendingTwoFactor {
  pendingToken: string;
}

interface SessionValue {
  status: SessionStatus;
  user: User | null;
  guest: GuestInfo | null;
  notice: string | null;
  pendingTwoFactor: PendingTwoFactor | null;
  signIn: (identifier: string, password: string) => Promise<'ok' | '2fa'>;
  confirmTwoFactor: (code: string) => Promise<void>;
  cancelTwoFactor: () => void;
  continueAsGuest: () => Promise<void>;
  signOut: () => Promise<void>;
  clearNotice: () => void;
  // Aplica un resultado de login obtenido fuera de signIn (por ejemplo, Google).
  applyLoginResult: (result: LoginResult) => Promise<'ok' | '2fa'>;
  // Vuelve a leer GET /me, por ejemplo después de editar el perfil.
  refreshUser: () => Promise<void>;
  // Cierra la sesión solo en el dispositivo y deja un aviso; para cuando el backend ya revocó la sesión.
  endLocalSession: (notice?: string) => Promise<void>;
}

const SessionContext = createContext<SessionValue | null>(null);

export function SessionProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<SessionStatus>('restoring');
  const [user, setUser] = useState<User | null>(null);
  const [guest, setGuest] = useState<GuestInfo | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [pendingTwoFactor, setPendingTwoFactor] = useState<PendingTwoFactor | null>(null);

  const applyUser = useCallback((next: User) => {
    setUser(next);
    setGuest(null);
    setPendingTwoFactor(null);

    if (isAdmin(next)) {
      setStatus('admin');
    } else if (isDriver(next)) {
      setStatus('driver');
    } else {
      setStatus('user');
    }
    connectRealtime();
  }, []);

  const applyGuest = useCallback((info: GuestInfo) => {
    setUser(null);
    setGuest(info);
    setPendingTwoFactor(null);
    setStatus('guest');
    connectRealtime();
  }, []);

  const applyNone = useCallback(() => {
    setUser(null);
    setGuest(null);
    setPendingTwoFactor(null);
    setStatus('none');
    disconnectRealtime();
  }, []);

  // Al abrir la app: primero la cuenta guardada y, si no hay, la sesión de invitado guardada.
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
  }, [applyUser, applyGuest, applyNone]);

  // Cierre voluntario: revoca la sesión de cuenta en el backend.
  const signOut = useCallback(async () => {
    disconnectRealtime();
    if (status === 'user' || status === 'driver' || status === 'admin') await logoutUser();
    await endGuestSession();
    applyNone();
  }, [status, applyNone]);

  // Cierre solo local, para sesión expirada: no llama al backend y evita el bucle de 401.
  const expireSession = useCallback(async () => {
    disconnectRealtime();
    await clearLocalSession();
    await endGuestSession();
    applyNone();
  }, [applyNone]);

  // Se registra después de restaurar, para que un token vencido al abrir la app no dispare este aviso.
  useEffect(() => {
    if (status === 'restoring') return;
    setSessionExpiredHandler(() => {
      setNotice(
        status === 'guest'
          ? 'Tu sesión de invitado expiró. Comienza una nueva para seguir.'
          : 'Tu sesión expiró. Inicia sesión nuevamente.',
      );
      void expireSession();
    });
    return () => setSessionExpiredHandler(null);
  }, [status, expireSession]);

  const signIn = useCallback(
    async (identifier: string, password: string): Promise<'ok' | '2fa'> => {
      const result = await loginUser(identifier, password);
      if (result.status === '2fa') {
        setPendingTwoFactor({ pendingToken: result.pendingToken });
        return '2fa';
      }
      await endGuestSession();
      setNotice(null);
      applyUser(result.user);
      return 'ok';
    },
    [applyUser],
  );

  const confirmTwoFactor = useCallback(
    async (code: string): Promise<void> => {
      if (!pendingTwoFactor) {
        throw new ApiError('No hay una verificación en dos pasos pendiente.', 0);
      }
      const { user: loggedUser } = await completeTwoFactorLogin(
        pendingTwoFactor.pendingToken,
        code,
      );
      setPendingTwoFactor(null);
      await endGuestSession();
      setNotice(null);
      applyUser(loggedUser);
    },
    [pendingTwoFactor, applyUser],
  );

  const cancelTwoFactor = useCallback(() => {
    setPendingTwoFactor(null);
  }, []);

  const continueAsGuest = useCallback(async () => {
    const info = await startGuestSession();
    setNotice(null);
    applyGuest(info);
  }, [applyGuest]);

  const clearNotice = useCallback(() => setNotice(null), []);

  const applyLoginResult = useCallback(
    async (result: LoginResult): Promise<'ok' | '2fa'> => {
      if (result.status === '2fa') {
        setPendingTwoFactor({ pendingToken: result.pendingToken });
        return '2fa';
      }
      await endGuestSession();
      setNotice(null);
      applyUser(result.user);
      return 'ok';
    },
    [applyUser],
  );

  const refreshUser = useCallback(async () => {
    const next = await getCurrentUser();
    setUser(next);
  }, []);

  const endLocalSession = useCallback(
    async (message?: string) => {
      await expireSession();
      setNotice(message ?? null);
    },
    [expireSession],
  );

  const value = useMemo(
    () => ({
      status,
      user,
      guest,
      notice,
      pendingTwoFactor,
      signIn,
      confirmTwoFactor,
      cancelTwoFactor,
      continueAsGuest,
      signOut,
      clearNotice,
      applyLoginResult,
      refreshUser,
      endLocalSession,
    }),
    [
      status,
      user,
      guest,
      notice,
      pendingTwoFactor,
      signIn,
      confirmTwoFactor,
      cancelTwoFactor,
      continueAsGuest,
      signOut,
      clearNotice,
      applyLoginResult,
      refreshUser,
      endLocalSession,
    ],
  );

  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export function useSession() {
  const context = useContext(SessionContext);
  if (!context) throw new Error('useSession debe usarse dentro de SessionProvider');
  return context;
}
