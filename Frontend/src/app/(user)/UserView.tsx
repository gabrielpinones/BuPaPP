import { useSignOut } from '@/hooks/use-sign-out';
import { useTheme } from '@/hooks/use-theme';
import { useSession } from '@/services/session';
import { Pressable, StyleSheet, Text, View } from 'react-native';

export default function UserView() {
  const { user } = useSession();
  const confirmSignOut = useSignOut();
  const colors = useTheme();

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      <Text style={[styles.title, { color: colors.text }]}>VoyBus</Text>
      <Text style={[styles.subtitle, { color: colors.textSecondary }]}>Usuario autenticado</Text>

      <Text style={[styles.description, { color: colors.text }]}>
        Bienvenido, {user?.name ?? 'pasajero'}.
      </Text>

      <Text style={[styles.info, { color: colors.textSecondary }]}>
        Aquí podrás ver tus líneas favoritas, paraderos y avisos.
      </Text>

      <Pressable
        style={[styles.button, { backgroundColor: colors.primary }]}
        onPress={confirmSignOut}
      >
        <Text style={[styles.buttonText, { color: colors.onPrimary }]}>Cerrar sesión</Text>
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
    marginTop: 20,
  },
  info: {
    marginVertical: 20,
    textAlign: 'center',
  },
  button: {
    padding: 16,
    borderRadius: 10,
  },
  buttonText: {
    fontWeight: 'bold',
  },
});
