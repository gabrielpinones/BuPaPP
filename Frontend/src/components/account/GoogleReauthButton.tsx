import * as Google from 'expo-auth-session/providers/google';
import { ShieldCheck } from 'lucide-react-native';
import { useState } from 'react';
import { Platform } from 'react-native';

import { Banner, BANNER_ICONS, Button } from '@/components/ui';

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

interface GoogleReauthButtonProps {
  /** ID token reciente de la cuenta que eligió la persona. */
  onToken: (idToken: string) => void;
  confirmed: boolean;
  error?: string;
  disabled?: boolean;
}

/** Vuelve a pedir la cuenta de Google para confirmar una acción sensible, sin iniciar sesión. */
export function GoogleReauthButton(props: GoogleReauthButtonProps) {
  if (!platformClientId) {
    return (
      <Banner
        variant="error"
        icon={BANNER_ICONS.error}
        title="No se puede confirmar con Google en este dispositivo"
        message="Pide la eliminación en voybus.cl/eliminar-cuenta."
      />
    );
  }
  return <GoogleReauthReady {...props} />;
}

function GoogleReauthReady({ onToken, confirmed, error, disabled = false }: GoogleReauthButtonProps) {
  const [request, , promptAsync] = Google.useIdTokenAuthRequest({
    webClientId: CLIENT_IDS.web,
    androidClientId: CLIENT_IDS.android,
    iosClientId: CLIENT_IDS.ios,
  });
  const [loading, setLoading] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);

  const handlePress = async () => {
    setFailure(null);
    setLoading(true);
    try {
      const response = await promptAsync();
      if (response.type === 'success') {
        const idToken = response.params.id_token ?? response.authentication?.idToken;
        if (idToken) onToken(idToken);
        else setFailure('Google no entregó la confirmación. Inténtalo de nuevo.');
      } else if (response.type === 'error') {
        setFailure('Google devolvió un error. Inténtalo de nuevo.');
      }
    } finally {
      setLoading(false);
    }
  };

  const message = error ?? failure;
  return (
    <>
      {confirmed ? (
        <Banner variant="success" icon={BANNER_ICONS.success} title="Cuenta de Google confirmada" />
      ) : (
        <Button
          variant="secondary"
          icon={ShieldCheck}
          label="Confirmar con Google"
          loading={loading}
          disabled={disabled || !request}
          onPress={handlePress}
        />
      )}
      {message ? <Banner variant="error" icon={BANNER_ICONS.error} title={message} /> : null}
    </>
  );
}
