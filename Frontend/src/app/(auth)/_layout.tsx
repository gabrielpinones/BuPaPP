import { Redirect, Stack } from 'expo-router';
import { ActivityIndicator, StyleSheet, View } from 'react-native';

import { useTheme } from '@/hooks/use-theme';
import { useSession } from '@/services/session';

// Recuperar la contraseña es para quien no tiene una cuenta abierta: sin sesión o como invitado.
// Con una cuenta abierta (pasajero, conductor o administrador) se vuelve al inicio.
export default function AuthLayout() {
  const { status } = useSession();
  const theme = useTheme();

  if (status === 'restoring') {
    return (
      <View style={[styles.loading, { backgroundColor: theme.background }]}>
        <ActivityIndicator size="large" color={theme.primary} />
      </View>
    );
  }

  if (status !== 'none' && status !== 'guest') {
    return <Redirect href="/" />;
  }

  return <Stack screenOptions={{ headerShown: false }} />;
}

const styles = StyleSheet.create({
  loading: { flex: 1, alignItems: 'center', justifyContent: 'center' },
});
