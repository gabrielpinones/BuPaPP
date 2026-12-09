import { Eye, EyeOff } from 'lucide-react-native';
import { Redirect, useLocalSearchParams, useRouter, type Href } from 'expo-router';
import { useRef, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';

import { AuthBanner } from '@/components/auth/AuthBanner';
import { AuthScreen, TEXT_BUTTON_OFFSET } from '@/components/auth/AuthScreen';
import { describeError, type AuthErrorInfo } from '@/components/auth/errors';
import { GoogleButton } from '@/components/auth/GoogleButton';
import { nextParams, safeNext } from '@/components/auth/safeNext';
<<<<<<< HEAD
=======
import '@/components/passenger/session-cleanup';
>>>>>>> origin/front/pasajero
import { identifierProblem, useFieldState } from '@/components/auth/validation';
import { Button, CodeField, TextField } from '@/components/ui';
import { Spacing, Type } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { normalizeIdentifier } from '@/services/authService';
import { useSession } from '@/services/session';

const AVISOS = {
  verificada: { title: 'Cuenta verificada', message: 'Inicia sesión para empezar.' },
  contrasena: { title: 'Contraseña actualizada', message: 'Inicia sesión con tu contraseña nueva.' },
} as const;

type FieldName = 'identifier' | 'password';

export default function LoginScreen() {
  const router = useRouter();
  const theme = useTheme();
  const params = useLocalSearchParams<{
    next?: string | string[];
    identificador?: string | string[];
    aviso?: string | string[];
  }>();
  const { status, notice, pendingTwoFactor, signIn, confirmTwoFactor, cancelTwoFactor, continueAsGuest } =
    useSession();

  // Todo lo que llega por la URL se filtra: `next` con safeNext, `aviso` contra una lista fija.
  const next = safeNext(params.next);
  const aviso =
    params.aviso === 'verificada' || params.aviso === 'contrasena' ? AVISOS[params.aviso] : null;

  // El identificador que llega por la URL (al volver del registro o de la recuperación) se copia al campo,
  // también cuando el login ya estaba abierto y solo cambian los parámetros.
  const urlIdentifier =
    typeof params.identificador === 'string' ? params.identificador.slice(0, 254) : '';
  const [identifier, setIdentifier] = useState(urlIdentifier);
  const [seenIdentifier, setSeenIdentifier] = useState(urlIdentifier);
  if (urlIdentifier !== seenIdentifier) {
    setSeenIdentifier(urlIdentifier);
    if (urlIdentifier) setIdentifier(urlIdentifier);
  }
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [code, setCode] = useState('');
  const [codeError, setCodeError] = useState<string | null>(null);
  const [message, setMessage] = useState<AuthErrorInfo | null>(null);
  const [loading, setLoading] = useState(false);
  const fields = useFieldState<FieldName>();
  const submitting = useRef(false);
  const submittingCode = useRef(false);

  // Quien ya tiene una cuenta abierta no necesita esta pantalla: va al destino (también justo después de
  // ingresar o de pasar el segundo factor, cuando la sesión pasa a user, driver o admin).
  if (status === 'user' || status === 'driver' || status === 'admin') {
    return <Redirect href={next as Href} />;
  }
  if (status === 'restoring') {
    return (
      <View style={[styles.loading, { backgroundColor: theme.background }]}>
        <ActivityIndicator size="large" color={theme.primary} />
      </View>
    );
  }

  const identifierError = identifierProblem(identifier);
  const passwordError = password ? null : 'Ingresa tu contraseña.';
  const showSummary = fields.attempted && Boolean(identifierError || passwordError);

  const handleLogin = async () => {
    fields.attempt();
    if (identifierError || passwordError || submitting.current) return;

    submitting.current = true;
    setLoading(true);
    setMessage(null);
    try {
      const result = await signIn(identifier.trim(), password);
      // 'ok': la sesión cambia y esta pantalla redirige. '2fa': se muestra el segundo paso.
      if (result === '2fa') {
        setCode('');
        setCodeError(null);
      }
    } catch (error) {
      setMessage(describeError(error, 'login'));
    } finally {
      submitting.current = false;
      setLoading(false);
    }
  };

  const handleVerifyTwoFactor = async (value: string) => {
    if (!/^\d{6}$/.test(value) || submittingCode.current) return;
    submittingCode.current = true;
    setLoading(true);
    setMessage(null);
    setCodeError(null);
    try {
      await confirmTwoFactor(value);
    } catch (error) {
      const info = describeError(error, 'twoFactor');
      if (info.kind === 'sessionExpired') {
        // La verificación venció: se vuelve al primer paso. Un código mal escrito se queda aquí.
        cancelTwoFactor();
        setCode('');
        setMessage(info);
      } else if (info.kind === 'wrongCode') {
        setCodeError(info.title);
      } else {
        setMessage(info);
      }
    } finally {
      submittingCode.current = false;
      setLoading(false);
    }
  };

  const handleCancelTwoFactor = () => {
    cancelTwoFactor();
    setCode('');
    setCodeError(null);
    setMessage(null);
  };

  const handleGuest = async () => {
    setLoading(true);
    setMessage(null);
    try {
      await continueAsGuest();
      router.replace(next as Href);
    } catch (error) {
      setMessage(describeError(error, 'login'));
    } finally {
      setLoading(false);
    }
  };

  const passwordToggle = (
    <Button
      variant="text"
      fullWidth={false}
      style={TEXT_BUTTON_OFFSET}
      icon={showPassword ? EyeOff : Eye}
      label={showPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'}
      onPress={() => setShowPassword((value) => !value)}
    />
  );

  if (pendingTwoFactor) {
    return (
      <AuthScreen>
        <Text role="heading" aria-level={1} style={[Type.title, { color: theme.text }]}>
          Verificación en dos pasos
        </Text>
        <Text style={[Type.body, { color: theme.textSecondary }]}>
          Ingresa el código de 6 dígitos de tu app de autenticación.
        </Text>
        <CodeField
          label="Código de 6 dígitos"
          value={code}
          onChangeText={(value) => {
            setCode(value);
            setCodeError(null);
          }}
          onComplete={handleVerifyTwoFactor}
          error={codeError ?? undefined}
          disabled={loading}
          autoFocus
        />
        {message ? <AuthBanner title={message.title} message={message.message} /> : null}
        <Button
          label="Verificar"
          loading={loading}
          loadingLabel="Verificando..."
          disabled={code.length < 6}
          hint={code.length < 6 ? 'Escribe los 6 dígitos para verificar.' : undefined}
          onPress={() => handleVerifyTwoFactor(code)}
        />
        <Button variant="text" label="Volver" disabled={loading} onPress={handleCancelTwoFactor} />
      </AuthScreen>
    );
  }

  return (
    <AuthScreen>
      <View style={styles.brand}>
        <Text role="heading" aria-level={1} style={[Type.display, { color: theme.text }]}>
          VoyBus
        </Text>
        <Text style={[Type.body, { color: theme.textSecondary }]}>
          Tu transporte público en Antofagasta.
        </Text>
      </View>

      {aviso ? <AuthBanner variant="success" title={aviso.title} message={aviso.message} /> : null}
      {notice ? <AuthBanner variant="stale" title={notice} /> : null}

      <TextField
        label="Correo o teléfono"
        required
        placeholder="correo@ejemplo.cl o 9 1234 5678"
        value={identifier}
        onChangeText={(value) => {
          setIdentifier(value);
          fields.changed('identifier');
        }}
        onBlur={() => fields.left('identifier')}
        error={fields.show('identifier') ? (identifierError ?? undefined) : undefined}
        keyboardType="default"
        autoCapitalize="none"
        autoComplete="username"
        textContentType="username"
        autoCorrect={false}
        spellCheck={false}
        returnKeyType="next"
        editable={!loading}
      />
      <TextField
        label="Contraseña"
        required
        placeholder="Ingresa tu contraseña"
        value={password}
        onChangeText={(value) => {
          setPassword(value);
          fields.changed('password');
        }}
        onBlur={() => fields.left('password')}
        error={fields.show('password') ? (passwordError ?? undefined) : undefined}
        secureTextEntry={!showPassword}
        autoCapitalize="none"
        autoComplete="current-password"
        textContentType="password"
        autoCorrect={false}
        spellCheck={false}
        returnKeyType="go"
        onSubmitEditing={handleLogin}
        editable={!loading}
      />
      <View style={styles.linksRow}>
        {passwordToggle}
        <Button
          variant="text"
          fullWidth={false}
          style={TEXT_BUTTON_OFFSET}
          label="¿Olvidaste tu contraseña?"
          onPress={() => router.push({ pathname: '/recuperar', params: nextParams(next) })}
        />
      </View>

      {showSummary ? (
        <AuthBanner title="Faltan datos" message="Revisa los campos con error y vuelve a intentarlo." />
      ) : null}
      {message ? <AuthBanner title={message.title} message={message.message} /> : null}
      {message?.kind === 'unverified' ? (
        <Button
          variant="secondary"
          label="Verificar cuenta"
          onPress={() =>
            router.push({
              pathname: '/register',
              params: { verificar: normalizeIdentifier(identifier), ...nextParams(next) },
            })
          }
        />
      ) : null}

      <Button label="Iniciar sesión" loading={loading} loadingLabel="Ingresando..." onPress={handleLogin} />

      <GoogleButton disabled={loading} />

      <View style={styles.secondary}>
        <Button
          variant="secondary"
          label="Crear cuenta"
          disabled={loading}
          onPress={() => router.push({ pathname: '/register', params: nextParams(next) })}
        />
        <Text style={[Type.caption, styles.center, { color: theme.textSecondary }]}>
          ¿Solo quieres explorar?
        </Text>
<<<<<<< HEAD
        <Button variant="text" label="Continuar como invitado" disabled={loading} onPress={handleGuest} />
=======
        <Button variant="text" label="Continuar sin cuenta" disabled={loading} onPress={handleGuest} />
>>>>>>> origin/front/pasajero
      </View>
    </AuthScreen>
  );
}

const styles = StyleSheet.create({
  loading: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  brand: { gap: Spacing.one, marginBottom: Spacing.two },
  linksRow: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', gap: Spacing.one },
  secondary: { gap: Spacing.two, marginTop: Spacing.two },
  center: { textAlign: 'center' },
});
