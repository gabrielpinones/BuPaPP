import { useRouter } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { useSignOut } from '@/hooks/use-sign-out';
import { useTheme } from '@/hooks/use-theme';

export default function UnauthenticatedUserView() {
  const router = useRouter();
  const confirmSignOut = useSignOut();
  const colors = useTheme();

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      <Text style={[styles.title, { color: colors.text }]}>VoyBus</Text>
      <Text style={[styles.subtitle, { color: colors.textSecondary }]}>Modo invitado</Text>

      <Text style={[styles.description, { color: colors.textSecondary }]}>
        Consulta líneas, paraderos y buses sin crear una cuenta.
      </Text>

      <Text style={[styles.info, { color: colors.textSecondary }]}>
        Sesión temporal activa
      </Text>

      <Pressable
        style={[styles.button, { backgroundColor: colors.primary }]}
        onPress={() => router.push('/login')}
      >
        <Text style={[styles.buttonText, { color: colors.onPrimary }]}>Iniciar sesión o registrarse</Text>
      </Pressable>

      <Pressable
        style={styles.secondaryButton}
        onPress={confirmSignOut}
      >
        <Text style={{ color: colors.text }}>Salir del modo invitado</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
  },
  title: {
    fontSize: 32,
    fontWeight: 'bold',
  },
  subtitle: {
    fontSize: 20,
    marginTop: 12,
  },
  description: {
    textAlign: 'center',
    marginTop: 16,
  },
  info: {
    marginVertical: 24,
  },
  button: {
    padding: 16,
    borderRadius: 10,
  },
  buttonText: {
    fontWeight: 'bold',
  },
  secondaryButton: {
    padding: 16,
  },
});
