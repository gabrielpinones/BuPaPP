import { Redirect } from 'expo-router';
import { useEffect } from 'react';
import { ActivityIndicator, View } from 'react-native';

import AppTabs from '@/components/app-tabs';
import { setColorSchemeChoice } from '@/hooks/color-scheme-store';
import { useTheme } from '@/hooks/use-theme';
import { useSession } from '@/services/session';
import { loadThemePreference } from '@/services/themePreference';

export default function TabsLayout() {
  const { status } = useSession();
  const colors = useTheme();

  // Tema elegido por la persona; si no se puede leer, sigue el del sistema.
  // Al salir de la sesión se vuelve al del sistema.
  useEffect(() => {
    if (status !== 'user' && status !== 'guest') return;
    loadThemePreference(status).catch(() => {});
    return () => setColorSchemeChoice('auto');
  }, [status]);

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
