// ver como dividir a telefono y computador (login.tsx)
import { useRouter } from 'expo-router';
import { useState } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';

import { useTheme } from '@/hooks/use-theme';
import { ApiError } from '@/services/api';
import { useSession } from '@/services/session';

export default function LoginScreen() {
  const router = useRouter();
  const colors = useTheme();

  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [message, setMessage] = useState<{ type: 'error' | 'info'; text: string } | null>(null);
  const [loading, setLoading] = useState(false);
  const {
    notice,
    pendingTwoFactor,
    signIn,
    confirmTwoFactor,
    cancelTwoFactor,
    continueAsGuest,
  } = useSession();

  const handleLogin = async () => {
    if (!identifier.trim() || !password.trim()) {
      setMessage({ type: 'error', text: 'Ingresa tu correo o teléfono y tu contraseña.' });
      return;
    }

    setLoading(true);
    setMessage(null);

    try {
      const result = await signIn(identifier.trim(), password);
      if (result === 'ok') {
        router.replace('/');
        return;
      }
      // Si requiere 2FA, limpiamos el código previo para iniciar el segundo paso.
      setCode('');
    } catch (error) {
      setMessage({
        type: 'error',
        text: error instanceof ApiError
          ? error.message
          : 'Ocurrió un error inesperado. Inténtalo de nuevo.',
      });
    } finally {
      setLoading(false);
    }
  };

  const handleVerifyTwoFactor = async () => {
    if (!/^\d{6}$/.test(code)) {
      return;
    }

    setLoading(true);
    setMessage(null);

    try {
      await confirmTwoFactor(code);
      router.replace('/');
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) {
        // Token temporal vencido o código inválido: regresamos al paso 1 para reautenticar.
        cancelTwoFactor();
        setCode('');
        setMessage({
          type: 'error',
          text: 'El código venció o no es válido. Inicia sesión de nuevo.',
        });
        return;
      }
      setMessage({
        type: 'error',
        text: error instanceof ApiError
          ? error.message
          : 'Ocurrió un error inesperado. Inténtalo de nuevo.',
      });
    } finally {
      setLoading(false);
    }
  };

  const handleCancelTwoFactor = () => {
    cancelTwoFactor();
    setCode('');
    setMessage(null);
  };

  const handleGuest = async () => {
    setLoading(true);
    setMessage(null);

    try {
      await continueAsGuest();
      router.replace('/');
    } catch (error) {
      setMessage({
        type: 'error',
        text: error instanceof ApiError
          ? error.message
          : 'No se pudo iniciar la sesión de invitado.',
      });
    } finally {
      setLoading(false);
    }
  };

  const isCodeValid = /^\d{6}$/.test(code);
  const displayMessage =
    message ?? (!pendingTwoFactor && notice ? { type: 'info' as const, text: notice } : null);
  const messageBanner = displayMessage ? (
    <Text
      style={[
        styles.message,
        {
          backgroundColor: colors.noticeSurface,
          borderColor: colors.noticeBorder,
          color: colors.noticeText,
        },
        displayMessage.type === 'error'
          ? [styles.messageError, { borderLeftColor: colors.error }]
          : null,
      ]}
      accessibilityRole="alert"
    >
      {displayMessage.type === 'error' ? '⚠ ' : ''}
      {displayMessage.text}
    </Text>
  ) : null;

  return (
    <KeyboardAvoidingView
      style={[styles.screen, { backgroundColor: colors.background }]}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        keyboardShouldPersistTaps="handled"
      >
        <View style={styles.container}>

          <View style={styles.brand}>
            <View style={[styles.logo, { backgroundColor: colors.text }]}>
              <Text style={[styles.logoText, { color: colors.background }]}>◆</Text>
            </View>

            <Text style={[styles.brandName, { color: colors.text }]}>VoyBus</Text>

            <Text style={[styles.tagline, { color: colors.textSecondary }]}>
              Tu transporte público en Antofagasta.
            </Text>

            <Text style={[styles.description, { color: colors.textSecondary }]}>
              Consulta líneas, paraderos y la ubicación
              de los buses en tiempo real.
            </Text>
          </View>

          {/* Formulario */}
          <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
            {pendingTwoFactor ? (
              <>
                <Text style={[styles.title, { color: colors.text }]}>Verificación en dos pasos</Text>

                <Text style={[styles.subtitle, { color: colors.textSecondary }]}>
                  Ingresa el código de 6 dígitos de tu app de autenticación.
                </Text>

                <Text style={[styles.label, { color: colors.text }]}>Código de 6 dígitos</Text>

                <TextInput
                  style={[
                    styles.input,
                    { color: colors.text, backgroundColor: colors.background, borderColor: colors.border },
                  ]}
                  placeholder="000000"
                  placeholderTextColor={colors.textSecondary}
                  value={code}
                  onChangeText={(text) => setCode(text.replace(/\D/g, '').slice(0, 6))}
                  keyboardType="number-pad"
                  maxLength={6}
                  textContentType="oneTimeCode"
                  autoComplete="one-time-code"
                />

                {messageBanner}

                <Pressable
                  style={[
                    styles.loginButton,
                    { backgroundColor: colors.primary },
                    (loading || !isCodeValid) && styles.buttonDisabled,
                  ]}
                  onPress={handleVerifyTwoFactor}
                  disabled={loading || !isCodeValid}
                >
                  <Text style={[styles.loginButtonText, { color: colors.onPrimary }]}>
                    {loading ? 'Verificando...' : 'Verificar'}
                  </Text>
                </Pressable>

                <Pressable
                  style={[styles.backLinkContainer, loading && styles.buttonDisabled]}
                  onPress={handleCancelTwoFactor}
                  disabled={loading}
                >
                  <Text style={[styles.backLinkText, { color: colors.textSecondary }]}>Volver</Text>
                </Pressable>
              </>
            ) : (
              <>
                <Text style={[styles.title, { color: colors.text }]}>Bienvenido de nuevo</Text>

                <Text style={[styles.subtitle, { color: colors.textSecondary }]}>
                  Inicia sesión para continuar explorando.
                </Text>

                <Text style={[styles.label, { color: colors.text }]}>Correo o teléfono</Text>

                <TextInput
                  style={[
                    styles.input,
                    { color: colors.text, backgroundColor: colors.background, borderColor: colors.border },
                  ]}
                  placeholder="correo@ejemplo.cl o 9 1234 5678"
                  placeholderTextColor={colors.textSecondary}
                  value={identifier}
                  onChangeText={setIdentifier}
                  keyboardType="default"
                  autoCapitalize="none"
                  autoComplete="username"
                  autoCorrect={false}
                />

                <Text style={[styles.label, { color: colors.text }]}>Contraseña</Text>

                <View
                  style={[
                    styles.passwordContainer,
                    { backgroundColor: colors.background, borderColor: colors.border },
                  ]}
                >
                  <TextInput
                    style={[styles.passwordInput, { color: colors.text }]}
                    placeholder="Ingresa tu contraseña"
                    placeholderTextColor={colors.textSecondary}
                    value={password}
                    onChangeText={setPassword}
                    secureTextEntry={!showPassword}
                  />

                  <Pressable
                    onPress={() => setShowPassword(!showPassword)}
                  >
                    <Text style={[styles.showPassword, { color: colors.textSecondary }]}>
                      {showPassword ? 'Ocultar' : 'Mostrar'}
                    </Text>
                  </Pressable>
                </View>

                {messageBanner}

                <Pressable
                  style={[
                    styles.loginButton,
                    { backgroundColor: colors.primary },
                    loading && styles.buttonDisabled,
                  ]}
                  onPress={handleLogin}
                  disabled={loading}
                >
                  <Text style={[styles.loginButtonText, { color: colors.onPrimary }]}>
                    {loading ? 'Ingresando...' : 'Iniciar sesión'}
                  </Text>
                </Pressable>

                <Pressable
                  style={[
                    styles.registerButton,
                    { backgroundColor: colors.surface, borderColor: colors.border },
                    loading && styles.buttonDisabled,
                  ]}
                  onPress={() => router.push('/register')}
                  disabled={loading}
                >
                  <Text style={[styles.registerButtonText, { color: colors.text }]}>
                    Crear una cuenta
                  </Text>
                </Pressable>

                <View style={styles.guestContainer}>
                  <Text style={[styles.guestText, { color: colors.textSecondary }]}>
                    ¿Solo quieres explorar?
                  </Text>

                  <Pressable
                    onPress={handleGuest}
                    disabled={loading}
                  >
                    <Text style={[styles.guestButton, { color: colors.textSecondary }]}>
                      Continuar como invitado
                    </Text>
                  </Pressable>
                </View>
              </>
            )}
          </View>

          <Text style={[styles.footer, { color: colors.textSecondary }]}>
            VoyBus · Transporte público de Antofagasta
          </Text>

        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
  },
  scrollContent: {
    flexGrow: 1,
    justifyContent: 'center',
    padding: 24,
  },
  container: {
    width: '100%',
    maxWidth: 460,
    alignSelf: 'center',
  },
  brand: {
    alignItems: 'center',
    marginBottom: 30,
  },
  logo: {
    width: 58,
    height: 58,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 12,
  },
  logoText: {
    fontSize: 32,
  },
  brandName: {
    fontSize: 30,
    fontWeight: 'bold',
  },
  tagline: {
    fontSize: 17,
    fontWeight: '600',
    marginTop: 8,
    textAlign: 'center',
  },
  description: {
    fontSize: 14,
    textAlign: 'center',
    marginTop: 8,
    lineHeight: 21,
  },
  card: {
    padding: 24,
    borderRadius: 20,
    borderWidth: 1,
  },
  title: {
    fontSize: 24,
    fontWeight: 'bold',
  },
  subtitle: {
    fontSize: 14,
    marginTop: 7,
    marginBottom: 25,
  },
  label: {
    fontSize: 14,
    fontWeight: '600',
    marginBottom: 8,
  },
  input: {
    height: 50,
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 14,
    marginBottom: 20,
  },
  passwordContainer: {
    height: 50,
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 14,
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 24,
  },
  passwordInput: {
    flex: 1,
  },
  showPassword: {
    fontWeight: '600',
    fontSize: 12,
    textDecorationLine: 'underline',
  },
  loginButton: {
    height: 50,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  loginButtonText: {
    fontSize: 15,
    fontWeight: 'bold',
  },
  registerButton: {
    height: 50,
    borderRadius: 10,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 12,
  },
  registerButtonText: {
    fontWeight: '600',
  },
  guestContainer: {
    alignItems: 'center',
    marginTop: 25,
    gap: 8,
  },
  guestText: {
    fontSize: 13,
  },
  guestButton: {
    fontWeight: 'bold',
    fontSize: 14,
    textDecorationLine: 'underline',
  },
  backLinkContainer: {
    alignItems: 'center',
    marginTop: 18,
  },
  backLinkText: {
    fontWeight: 'bold',
    fontSize: 14,
    textDecorationLine: 'underline',
  },
  footer: {
    textAlign: 'center',
    fontSize: 12,
    marginTop: 24,
  },
  message: {
    fontSize: 14,
    lineHeight: 20,
    padding: 12,
    borderRadius: 10,
    borderWidth: 1,
    marginBottom: 16,
  },
  messageError: {
    borderLeftWidth: 4,
  },
  buttonDisabled: {
    opacity: 0.6,
  },
});
