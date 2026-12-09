<<<<<<< HEAD
import { Redirect } from 'expo-router';
=======
import { Redirect, useRouter } from 'expo-router';
>>>>>>> origin/front/pasajero
import { useEffect, useRef } from 'react';
import { ActivityIndicator, View } from 'react-native';

import AppTabs from '@/components/app-tabs';
import { getSessionKey } from '@/components/notices';
import { setColorSchemeChoice } from '@/hooks/color-scheme-store';
import { useTheme } from '@/hooks/use-theme';
<<<<<<< HEAD
import { registerForPush } from '@/services/pushService';
=======
import { registerForPush, subscribeToPushTaps } from '@/services/pushService';
>>>>>>> origin/front/pasajero
import { useSession } from '@/services/session';
import { loadThemePreference } from '@/services/themePreference';

export default function TabsLayout() {
  const { status, user, guest } = useSession();
  const colors = useTheme();
<<<<<<< HEAD
=======
  const router = useRouter();
>>>>>>> origin/front/pasajero
  const sessionKey = getSessionKey(status, user, guest);
  const registeredSessionRef = useRef<string | null>(null);

  // Tema elegido por la persona; si no se puede leer, sigue el del sistema.
  // Al salir de la sesión se vuelve al del sistema.
  useEffect(() => {
    if (status !== 'user' && status !== 'guest') return;
    loadThemePreference(status).catch(() => {});
    return () => setColorSchemeChoice('auto');
  }, [status]);

  // Registra el dispositivo para push una vez por sesión (en web o sin permiso responde skipped).
  useEffect(() => {
    if (!sessionKey) {
      registeredSessionRef.current = null;
      return;
    }
    if (registeredSessionRef.current === sessionKey) return;
    registeredSessionRef.current = sessionKey;
    registerForPush().catch(() => {});
  }, [sessionKey]);

<<<<<<< HEAD
=======
  useEffect(() => {
    if (status !== 'user' && status !== 'guest') return;
    return subscribeToPushTaps((data) => {
      router.push(data.relatedType === 'trip' ? '/viaje' : '/avisos');
    });
  }, [status, router]);

>>>>>>> origin/front/pasajero
  if (status === 'restoring') {
    return (
      <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center' }}>
        <ActivityIndicator size="large" color={colors.primary} />
      </View>
    );
  }

  if (status === 'none') {
    return <Redirect href="/login" />;//login
  }

  if (status === 'admin') {
    return <Redirect href="/(admin)/AdminView" />;
  }

  if (status !== 'guest' && status !== 'user') {
    return <Redirect href="/" />;
  }

  return <AppTabs />;
}
