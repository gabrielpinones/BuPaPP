import * as Google from 'expo-auth-session/providers/google';
import * as WebBrowser from 'expo-web-browser';
import { useState } from 'react';
import { Platform, StyleSheet, Text, View } from 'react-native';

import { Button } from '@/components/ui';
import { Border, Spacing, Type } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { loginWithGoogle } from '@/services/authService';
import { useSession } from '@/services/session';

import { AuthBanner } from './AuthBanner';
import { describeError, type AuthErrorInfo } from './errors';

WebBrowser.maybeCompleteAuthSession();

// Cada variable se escribe completa para que Metro la reemplace al compilar.
const CLIENT_IDS = {
  web: process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID,
  android: process.env.EXPO_PUBLIC_GOOGLE_ANDROID_CLIENT_ID,
  ios: process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID,
};
const platformClientId = Platform.select({
  web: CLIENT_IDS.web,
  android: CLIENT_IDS.android,
  ios: CLIENT_IDS.ios,
});

interface GoogleButtonProps {
  /** Se llama al terminar el ingreso con Google: 'ok' con sesión, '2fa' si falta el segundo factor. */
  onDone?: (outcome: 'ok' | '2fa') => void;
  disabled?: boolean;
}

/** «Continuar con Google». Queda oculto mientras no exista el client ID de la plataforma. */
export function GoogleButton(props: GoogleButtonProps) {
  if (!platformClientId) return null;
  return <GoogleButtonReady {...props} />;
}

function GoogleButtonReady({ onDone, disabled = false }: GoogleButtonProps) {
  const theme = useTheme();
  const { applyLoginResult } = useSession();
  const [request, , promptAsync] = Google.useIdTokenAuthRequest({
    webClientId: CLIENT_IDS.web,
    androidClientId: CLIENT_IDS.android,
    iosClientId: CLIENT_IDS.ios,
  });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<AuthErrorInfo | null>(null);

  const handlePress = async () => {
    setError(null);
    setLoading(true);
    try {
      const response = await promptAsync();
      // Cancelar o cerrar la ventana no es un error: no se muestra nada.
      if (response.type === 'success') {
        const idToken = response.params.id_token ?? response.authentication?.idToken;
        if (!idToken) throw new Error('Google no entregó el token');
        const outcome = await applyLoginResult(await loginWithGoogle(idToken));
        onDone?.(outcome);
      } else if (response.type === 'error') {
        throw response.error ?? new Error('Google devolvió un error');
      }
    } catch (e) {
      setError(describeError(e, 'google'));
    } finally {
      setLoading(false);
    }
  };

  return (
    <View style={styles.wrapper}>
      <View style={styles.divider} aria-hidden>
        <View style={[styles.line, { backgroundColor: theme.border }]} />
        <Text style={[Type.caption, { color: theme.textSecondary }]}>o</Text>
        <View style={[styles.line, { backgroundColor: theme.border }]} />
      </View>
      {error ? <AuthBanner title={error.title} message={error.message} /> : null}
      <Button
        variant="secondary"
        label="Continuar con Google"
        loading={loading}
        disabled={disabled || !request}
        onPress={handlePress}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: { alignSelf: 'stretch', gap: Spacing.three },
  divider: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three },
  line: { flex: 1, height: Border.thin },
});
