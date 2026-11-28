import { useRouter } from 'expo-router';
import { useCallback } from 'react';
import { Alert, Platform } from 'react-native';

import { useSession } from '@/services/session';

// Pide confirmacion, cierra la sesion (revoca la de cuenta) y vuelve al login sin dejar "atras".
export function useSignOut() {
  const router = useRouter();
  const { status, signOut } = useSession();

  return useCallback(() => {
    const isGuest = status === 'guest';
    const title = isGuest ? '¿Salir del modo invitado?' : '¿Cerrar sesión?';
    const message = isGuest
      ? 'Saldrás del modo invitado y volverás al inicio.'
      : 'Tendrás que ingresar de nuevo para usar tu cuenta.';
    const confirmLabel = isGuest ? 'Salir' : 'Cerrar sesión';

    const run = async () => {
      await signOut();
      router.replace('/login');
    };

    if (Platform.OS === 'web') {
      if (window.confirm(`${title}\n${message}`)) void run();
      return;
    }
    Alert.alert(title, message, [
      { text: 'Cancelar', style: 'cancel' },
      { text: confirmLabel, style: 'destructive', onPress: () => void run() },
    ]);
  }, [status, signOut, router]);
}
