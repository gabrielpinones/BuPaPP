import { Redirect, useRouter } from 'expo-router';
import { useEffect, useRef } from 'react';
import { ActivityIndicator, View } from 'react-native';

import AppTabs from '@/components/app-tabs';
import { getSessionKey } from '@/components/notices';
import { setColorSchemeChoice } from '@/hooks/color-scheme-store';
import { useTheme } from '@/hooks/use-theme';
import { registerForPush, subscribeToPushTaps } from '@/services/pushService';
import { useSession } from '@/services/session';
import { loadThemePreference } from '@/services/themePreference';

export default function TabsLayout() {
  const { status, user, guest } = useSession();
  const colors = useTheme();
  const router = useRouter();
  const sessionKey = getSessionKey(status, user, guest);
  const registeredSessionRef = useRef<string | null>(null);

  // Tema elegido por la persona; si no se puede leer, sigue el del sistema.
  // Al salir de la sesión se vuelve al del sistema.
  useEffect(() => {
    if (status !== 'user' && status !== 'guest') return;
    loadThemePreference(status).catch(() => {});
    return () => setColorSchemeChoice('auto');
  }, [status]);

  // El admin registra su push en AdminView; con su clave este efecto correría antes del Redirect.
  const pushSessionKey = status === 'user' || status === 'guest' ? sessionKey : null;

  // Registra el dispositivo para push una vez por sesión (en web o sin permiso responde skipped).
  useEffect(() => {
    if (!pushSessionKey) {
      registeredSessionRef.current = null;
      return;
    }
    if (registeredSessionRef.current === pushSessionKey) return;
    registeredSessionRef.current = pushSessionKey;
    registerForPush().catch(() => {});
  }, [pushSessionKey]);

  useEffect(() => {
    if (status !== 'user' && status !== 'guest') return;
    return subscribeToPushTaps((data) => {
      router.push(data.relatedType === 'trip' ? '/viaje' : '/avisos');
    });
  }, [status, router]);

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
