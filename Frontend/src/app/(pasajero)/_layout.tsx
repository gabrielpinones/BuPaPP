import { Redirect, Stack } from 'expo-router';
import { ActivityIndicator, View } from 'react-native';

import { useTheme } from '@/hooks/use-theme';
import { useSession } from '@/services/session';

// Pantallas de pasajero (invitado o con cuenta): detalle de línea y de paradero.
export default function PasajeroLayout() {
  const { status } = useSession();
  const colors = useTheme();

  if (status === 'restoring') {
    return (
      <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: colors.background }}>
        <ActivityIndicator size="large" color={colors.primary} />
      </View>
    );
  }

  if (status !== 'guest' && status !== 'user') {
    return <Redirect href="/" />;
  }

  return <Stack screenOptions={{ headerShown: false }} />;
}
