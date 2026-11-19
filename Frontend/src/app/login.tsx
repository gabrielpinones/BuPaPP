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

import { ApiError } from '@/services/api';
import { useSession } from '@/services/session';

export default function LoginScreen() {
  const router = useRouter();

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
        displayMessage.type === 'error'
          ? styles.messageError
          : styles.messageInfo,
      ]}
      accessibilityRole="alert"
    >
      {displayMessage.type === 'error' ? '⚠ ' : ''}
      {displayMessage.text}
    </Text>
  ) : null;

  return (
    <KeyboardAvoidingView
      style={styles.screen}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        keyboardShouldPersistTaps="handled"
      >
        <View style={styles.container}>

          <View style={styles.brand}>
            <View style={styles.logo}>
              <Text style={styles.logoText}>◆</Text>
            </View>

            <Text style={styles.brandName}>BuPPaP</Text>

            <Text style={styles.tagline}>
              Tu transporte público en Antofagasta.
            </Text>

            <Text style={styles.description}>
              Consulta líneas, paraderos y la ubicación
              de los buses en tiempo real.
            </Text>
          </View>

          {/* Formulario */}
          <View style={styles.card}>
            {pendingTwoFactor ? (
              <>
                <Text style={styles.title}>Verificación en dos pasos</Text>

                <Text style={styles.subtitle}>
                  Ingresa el código de 6 dígitos de tu app de autenticación.
                </Text>

                <Text style={styles.label}>Código de 6 dígitos</Text>

                <TextInput
                  style={styles.input}
                  placeholder="000000"
                  placeholderTextColor="#929DA2"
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
                    (loading || !isCodeValid) && styles.buttonDisabled,
                  ]}
                  onPress={handleVerifyTwoFactor}
                  disabled={loading || !isCodeValid}
                >
                  <Text style={styles.loginButtonText}>
                    {loading ? 'Verificando...' : 'Verificar'}
                  </Text>
                </Pressable>

                <Pressable
                  style={[styles.backLinkContainer, loading && styles.buttonDisabled]}
                  onPress={handleCancelTwoFactor}
                  disabled={loading}
                >
                  <Text style={styles.backLinkText}>Volver</Text>
                </Pressable>
              </>
            ) : (
              <>
                <Text style={styles.title}>Bienvenido de nuevo</Text>

                <Text style={styles.subtitle}>
                  Inicia sesión para continuar explorando.
                </Text>

                <Text style={styles.label}>Correo o teléfono</Text>

                <TextInput
                  style={styles.input}
                  placeholder="correo@ejemplo.cl o 9 1234 5678"
                  placeholderTextColor="#929DA2"
                  value={identifier}
                  onChangeText={setIdentifier}
                  keyboardType="default"
                  autoCapitalize="none"
                  autoComplete="username"
                  autoCorrect={false}
                />

                <Text style={styles.label}>Contraseña</Text>

                <View style={styles.passwordContainer}>
                  <TextInput
                    style={styles.passwordInput}
                    placeholder="Ingresa tu contraseña"
                    placeholderTextColor="#929DA2"
                    value={password}
                    onChangeText={setPassword}
                    secureTextEntry={!showPassword}
                  />

                  <Pressable
                    onPress={() => setShowPassword(!showPassword)}
                  >
                    <Text style={styles.showPassword}>
                      {showPassword ? 'Ocultar' : 'Mostrar'}
                    </Text>
                  </Pressable>
                </View>

                {messageBanner}

                <Pressable
                  style={[styles.loginButton, loading && styles.buttonDisabled]}
                  onPress={handleLogin}
                  disabled={loading}
                >
                  <Text style={styles.loginButtonText}>
                    {loading ? 'Ingresando...' : 'Iniciar sesión'}
                  </Text>
                </Pressable>

                <Pressable
                  style={[styles.registerButton, loading && styles.buttonDisabled]}
                  onPress={() => router.push('/register')}
                  disabled={loading}
                >
                  <Text style={styles.registerButtonText}>
                    Crear una cuenta
                  </Text>
                </Pressable>

                <View style={styles.guestContainer}>
                  <Text style={styles.guestText}>
                    ¿Solo quieres explorar?
                  </Text>

                  <Pressable
                    onPress={handleGuest}
                    disabled={loading}
                  >
                    <Text style={styles.guestButton}>
                      Continuar como invitado
                    </Text>
                  </Pressable>
                </View>
              </>
            )}
          </View>

          <Text style={styles.footer}>
            BuPPaP · Transporte público de Antofagasta
          </Text>

        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: '#F5F7F8',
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
    backgroundColor: '#DCE9EC',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 12,
  },
  logoText: {
    fontSize: 32,
    color: '#26343B',
  },
  brandName: {
    fontSize: 30,
    fontWeight: 'bold',
    color: '#26343B',
  },
  tagline: {
    fontSize: 17,
    fontWeight: '600',
    color: '#526C76',
    marginTop: 8,
    textAlign: 'center',
  },
  description: {
    fontSize: 14,
    color: '#65747A',
    textAlign: 'center',
    marginTop: 8,
    lineHeight: 21,
  },
  card: {
    backgroundColor: '#FFFFFF',
    padding: 24,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: '#DCE9EC',
  },
  title: {
    fontSize: 24,
    fontWeight: 'bold',
    color: '#26343B',
  },
  subtitle: {
    fontSize: 14,
    color: '#718087',
    marginTop: 7,
    marginBottom: 25,
  },
  label: {
    fontSize: 14,
    fontWeight: '600',
    color: '#26343B',
    marginBottom: 8,
  },
  input: {
    height: 50,
    borderWidth: 1,
    borderColor: '#DCE9EC',
    borderRadius: 10,
    paddingHorizontal: 14,
    marginBottom: 20,
    color: '#26343B',
    backgroundColor: '#F5F7F8',
  },
  passwordContainer: {
    height: 50,
    borderWidth: 1,
    borderColor: '#DCE9EC',
    borderRadius: 10,
    paddingHorizontal: 14,
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 24,
    backgroundColor: '#F5F7F8',
  },
  passwordInput: {
    flex: 1,
    color: '#26343B',
  },
  showPassword: {
    color: '#526C76',
    fontWeight: '600',
    fontSize: 12,
  },
  loginButton: {
    height: 50,
    borderRadius: 10,
    backgroundColor: '#26343B',
    alignItems: 'center',
    justifyContent: 'center',
  },
  loginButtonText: {
    color: '#F5F7F8',
    fontSize: 15,
    fontWeight: 'bold',
  },
  registerButton: {
    height: 50,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#C6D8DE',
    backgroundColor: '#DCE9EC',
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 12,
  },
  registerButtonText: {
    color: '#26343B',
    fontWeight: '600',
  },
  guestContainer: {
    alignItems: 'center',
    marginTop: 25,
    gap: 8,
  },
  guestText: {
    color: '#718087',
    fontSize: 13,
  },
  guestButton: {
    color: '#526C76',
    fontWeight: 'bold',
    fontSize: 14,
  },
  backLinkContainer: {
    alignItems: 'center',
    marginTop: 18,
  },
  backLinkText: {
    color: '#526C76',
    fontWeight: 'bold',
    fontSize: 14,
  },
  footer: {
    textAlign: 'center',
    color: '#929DA2',
    fontSize: 12,
    marginTop: 24,
  },
  message: {
    fontSize: 14,
    lineHeight: 20,
    padding: 12,
    borderRadius: 10,
    marginBottom: 16,
  },
  messageError: {
    backgroundColor: '#FBE9E7',
    color: '#8A2D1F',
  },
  messageInfo: {
    backgroundColor: '#DCE9EC',
    color: '#26343B',
  },
  buttonDisabled: {
    opacity: 0.6,
  },
});