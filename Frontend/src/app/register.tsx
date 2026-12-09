import { Eye, EyeOff } from 'lucide-react-native';
import { Redirect, useLocalSearchParams, useRouter, type Href } from 'expo-router';
import { useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { AuthBanner } from '@/components/auth/AuthBanner';
import { AuthScreen, TEXT_BUTTON_OFFSET } from '@/components/auth/AuthScreen';
import { describeError, type AuthErrorInfo } from '@/components/auth/errors';
import { GoogleButton } from '@/components/auth/GoogleButton';
import { MethodSwitch, type Method } from '@/components/auth/MethodSwitch';
import { nextParams, safeNext } from '@/components/auth/safeNext';
<<<<<<< HEAD
=======
import '@/components/passenger/session-cleanup';
>>>>>>> origin/front/pasajero
import { TermsCheckbox } from '@/components/auth/TermsCheckbox';
import { useCountdown } from '@/components/auth/useCountdown';
import {
  confirmProblem,
  emailProblem,
  formatPhone,
  nameProblem,
  passwordProblem,
  PASSWORD_HELP,
  PASSWORD_RULES,
  PHONE_HELP,
  phoneProblem,
  useFieldState,
} from '@/components/auth/validation';
import { Button, CodeField, TextField } from '@/components/ui';
import { Spacing, Type } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import {
  normalizeIdentifier,
  registerAccount,
  registerPhone,
  resendVerificationCode,
  verifyAccount,
} from '@/services/authService';
import { useSession } from '@/services/session';

type Step = 'form' | 'verify';
type FieldName = 'name' | 'email' | 'phone' | 'password' | 'confirm' | 'terms';

const RESEND_SECONDS = 60;

export default function RegisterScreen() {
  const router = useRouter();
  const theme = useTheme();
  const params = useLocalSearchParams<{ next?: string | string[]; verificar?: string | string[] }>();
<<<<<<< HEAD
  const { status, signIn } = useSession();
=======
  const { status, signIn, continueAsGuest } = useSession();
>>>>>>> origin/front/pasajero

  const next = safeNext(params.next);
  // `verificar` viene del login con una cuenta sin verificar: se abre directo el paso del código.
  const pending =
    typeof params.verificar === 'string' && params.verificar.length > 0
      ? params.verificar.slice(0, 254)
      : null;

  const [step, setStep] = useState<Step>(pending ? 'verify' : 'form');
  const [method, setMethod] = useState<Method>(pending && !pending.includes('@') ? 'phone' : 'email');
  const [name, setName] = useState('');
  const [email, setEmail] = useState(pending?.includes('@') ? pending : '');
  const [phone, setPhone] = useState(pending && !pending.includes('@') ? pending : '');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [accepted, setAccepted] = useState(false);
  const [codeSent, setCodeSent] = useState(false);
  const [code, setCode] = useState('');
  const [codeError, setCodeError] = useState<string | null>(null);
  const [identifierError, setIdentifierError] = useState<string | null>(null);
  const [message, setMessage] = useState<AuthErrorInfo | null>(null);
  const [resent, setResent] = useState(false);
<<<<<<< HEAD
  const [phase, setPhase] = useState<'idle' | 'registering' | 'verifying' | 'entering' | 'resending'>('idle');
=======
  const [phase, setPhase] = useState<'idle' | 'registering' | 'verifying' | 'entering' | 'resending' | 'guest'>(
    'idle',
  );
>>>>>>> origin/front/pasajero
  const busy = useRef(false);
  const fields = useFieldState<FieldName>();
  const countdown = useCountdown();

  const isEmail = method === 'email';
  const identifier = isEmail ? email.trim().toLowerCase() : normalizeIdentifier(phone);
  const loading = phase !== 'idle';

  const problems: Record<FieldName, string | null> = {
    terms: accepted ? null : 'Acepta los términos para crear tu cuenta.',
    name: nameProblem(name),
    email: emailProblem(email),
    phone: phoneProblem(phone),
    password: passwordProblem(password),
    confirm: confirmProblem(password, confirm),
  };
  const identifierField: FieldName = isEmail ? 'email' : 'phone';
  const hasProblems = Boolean(
    problems.name ||
      problems[identifierField] ||
      problems.password ||
      problems.confirm ||
      problems.terms,
  );
  const fieldError = (field: FieldName) =>
    fields.show(field) ? (problems[field] ?? undefined) : undefined;

  // Quien ya tiene una cuenta abierta no necesita registrarse: va al destino (también justo después del
  // ingreso automático, cuando la sesión pasa a user).
  if (status === 'user' || status === 'driver' || status === 'admin') {
    return <Redirect href={next as Href} />;
  }

  const goBack = () => (router.canGoBack() ? router.back() : router.replace('/login'));

  const changeMethod = (value: Method) => {
    setMethod(value);
    setIdentifierError(null);
    setMessage(null);
  };

  const backToForm = () => {
    setStep('form');
    setCode('');
    setCodeError(null);
    setMessage(null);
    setResent(false);
  };

  const handleRegister = async () => {
    fields.attempt();
    if (hasProblems || busy.current) return;
    busy.current = true;
    setPhase('registering');
    setMessage(null);
    setIdentifierError(null);
    try {
      if (isEmail) {
        await registerAccount({
          name: name.trim(),
          email: identifier,
          password,
          confirmPassword: confirm,
        });
      } else {
        await registerPhone({
          name: name.trim(),
          phone: identifier,
          password,
          confirmPassword: confirm,
        });
      }
      setCode('');
      setCodeError(null);
      setResent(false);
      countdown.start(RESEND_SECONDS);
      setCodeSent(true);
      setStep('verify');
    } catch (error) {
      const info = describeError(error, 'register');
      if (info.kind === 'conflict') {
        setIdentifierError(
          isEmail
            ? 'Ya existe una cuenta con este correo. Inicia sesión o recupera tu contraseña.'
            : 'Ya existe una cuenta con este teléfono. Inicia sesión o recupera tu contraseña.',
        );
      } else {
        setMessage(info);
      }
    } finally {
      busy.current = false;
      setPhase('idle');
    }
  };

  const handleVerify = async (value: string) => {
    if (!/^\d{6}$/.test(value) || busy.current) return;
    busy.current = true;
    setPhase('verifying');
    setMessage(null);
    setCodeError(null);
    try {
      await verifyAccount(identifier, value);
    } catch (error) {
      const info = describeError(error, 'verify');
      if (info.kind === 'wrongCode') setCodeError(info.title);
      else setMessage(info);
      busy.current = false;
      setPhase('idle');
      return;
    }

    // Cuenta verificada: con la contraseña en memoria se inicia sesión sola. Si no se puede, vuelve al login.
    if (password) {
      setPhase('entering');
      try {
        // 'ok': la sesión cambia y esta pantalla redirige al destino sola.
        if ((await signIn(identifier, password)) === 'ok') return;
      } catch {
        // Se sigue al login con el identificador escrito.
      }
    }
    router.dismissTo({
      pathname: '/login',
      params: { identificador: identifier, aviso: 'verificada', ...nextParams(next) },
    });
  };

  const handleResend = async () => {
    if (busy.current) return;
    busy.current = true;
    setPhase('resending');
    setMessage(null);
    setResent(false);
    try {
      await resendVerificationCode(identifier);
      countdown.start(RESEND_SECONDS);
      setCodeSent(true);
      setCode('');
      setCodeError(null);
      setResent(true);
    } catch (error) {
      const info = describeError(error, 'resend');
      if (info.kind === 'tooSoon') countdown.start(info.seconds ?? RESEND_SECONDS);
      else setMessage(info);
    } finally {
      busy.current = false;
      setPhase('idle');
    }
  };

<<<<<<< HEAD
=======
  const handleGuest = async () => {
    if (busy.current) return;
    busy.current = true;
    setPhase('guest');
    setMessage(null);
    try {
      await continueAsGuest();
      router.replace(next as Href);
    } catch (error) {
      setMessage(describeError(error, 'verify'));
    } finally {
      busy.current = false;
      setPhase('idle');
    }
  };

>>>>>>> origin/front/pasajero
  const showSummary = fields.attempted && hasProblems;
  const passwordProps = {
    secureTextEntry: !showPassword,
    autoCapitalize: 'none',
    autoComplete: 'new-password',
    textContentType: 'newPassword',
    passwordRules: PASSWORD_RULES,
    autoCorrect: false,
    spellCheck: false,
    editable: !loading,
  } as const;

  if (step === 'verify') {
    const target = isEmail ? identifier : formatPhone(identifier);
    return (
      <AuthScreen
        title={isEmail ? 'Verifica tu correo' : 'Verifica tu teléfono'}
        onBack={pending ? goBack : backToForm}
      >
        <Text style={[Type.body, { color: theme.text }]}>
          {codeSent
            ? isEmail
              ? `Enviamos un código de 6 dígitos a ${target}.`
              : `Enviamos un código de 6 dígitos por SMS al ${target}.`
            : `Escribe el código de 6 dígitos que recibiste ${isEmail ? 'en' : 'por SMS en'} ${target}. Si venció, pide uno nuevo.`}
        </Text>
        {resent ? (
          <AuthBanner
            variant="success"
            title="Enviamos un código nuevo"
            message={
              isEmail
                ? 'Puede tardar un minuto en llegar. Revisa también el correo no deseado.'
                : 'Puede tardar un minuto en llegar.'
            }
          />
        ) : null}
        <CodeField
          label="Código de 6 dígitos"
          help="Vence en 15 minutos."
          value={code}
          onChangeText={(value) => {
            setCode(value);
            setCodeError(null);
          }}
          onComplete={handleVerify}
          error={codeError ?? undefined}
          disabled={loading}
          autoFocus
        />
        {message ? <AuthBanner title={message.title} message={message.message} /> : null}
        <Button
          label="Verificar cuenta"
          loading={phase === 'verifying' || phase === 'entering'}
          loadingLabel={phase === 'entering' ? 'Entrando...' : 'Verificando...'}
          disabled={code.length < 6}
          hint={code.length < 6 ? 'Escribe los 6 dígitos para verificar.' : undefined}
          onPress={() => handleVerify(code)}
        />
        <Button
          variant="secondary"
          label="Reenviar código"
          loading={phase === 'resending'}
          loadingLabel="Reenviando..."
          disabled={countdown.seconds > 0}
          hint={countdown.seconds > 0 ? `Podrás pedir otro código en ${countdown.seconds} s.` : undefined}
          onPress={handleResend}
        />
        <Button
          variant="text"
          label={isEmail ? 'Cambiar correo' : 'Cambiar teléfono'}
          disabled={loading}
          onPress={backToForm}
        />
<<<<<<< HEAD
=======
        <Button variant="text" label="Continuar sin cuenta" disabled={loading} onPress={handleGuest} />
>>>>>>> origin/front/pasajero
      </AuthScreen>
    );
  }

  return (
    <AuthScreen title="Crear cuenta" onBack={goBack}>
      <Text style={[Type.label, { color: theme.text }]}>Cómo quieres registrarte</Text>
      <MethodSwitch label="Cómo quieres registrarte" value={method} onChange={changeMethod} disabled={loading} />

      <TextField
        label="Nombre"
        required
        placeholder="Tu nombre completo"
        value={name}
        onChangeText={(value) => {
          setName(value);
          fields.changed('name');
        }}
        onBlur={() => fields.left('name')}
        error={fieldError('name')}
        autoComplete="name"
        textContentType="name"
        autoCapitalize="words"
        returnKeyType="next"
        editable={!loading}
      />
      {isEmail ? (
        <TextField
          key="email"
          label="Correo electrónico"
          required
          placeholder="nombre@correo.cl"
          value={email}
          onChangeText={(value) => {
            setEmail(value);
            setIdentifierError(null);
            fields.changed('email');
          }}
          onBlur={() => fields.left('email')}
          error={identifierError ?? fieldError('email')}
          keyboardType="email-address"
          autoCapitalize="none"
          autoComplete="username"
          textContentType="username"
          autoCorrect={false}
          spellCheck={false}
          returnKeyType="next"
          editable={!loading}
        />
      ) : (
        <TextField
          key="phone"
          label="Teléfono"
          required
          help={PHONE_HELP}
          placeholder="9 1234 5678"
          value={phone}
          onChangeText={(value) => {
            setPhone(value);
            setIdentifierError(null);
            fields.changed('phone');
          }}
          onBlur={() => fields.left('phone')}
          error={identifierError ?? fieldError('phone')}
          keyboardType="phone-pad"
          autoComplete="tel"
          textContentType="telephoneNumber"
          autoCorrect={false}
          returnKeyType="next"
          editable={!loading}
        />
      )}
      <TextField
        label="Contraseña"
        required
        help={PASSWORD_HELP}
        placeholder="8 a 15 caracteres"
        value={password}
        onChangeText={(value) => {
          setPassword(value);
          fields.changed('password');
        }}
        onBlur={() => fields.left('password')}
        error={fieldError('password')}
        returnKeyType="next"
        {...passwordProps}
      />
      <TextField
        label="Confirmar contraseña"
        required
        placeholder="Repite la contraseña"
        value={confirm}
        onChangeText={(value) => {
          setConfirm(value);
          fields.changed('confirm');
        }}
        onBlur={() => fields.left('confirm')}
        error={fieldError('confirm')}
        returnKeyType="go"
        onSubmitEditing={handleRegister}
        {...passwordProps}
      />
      <Button
        variant="text"
        fullWidth={false}
        style={TEXT_BUTTON_OFFSET}
        icon={showPassword ? EyeOff : Eye}
        label={showPassword ? 'Ocultar contraseñas' : 'Mostrar contraseñas'}
        onPress={() => setShowPassword((value) => !value)}
      />
      <TermsCheckbox
        checked={accepted}
        onChange={(value) => {
          setAccepted(value);
          fields.changed('terms');
        }}
        onBlur={() => fields.left('terms')}
        error={fieldError('terms')}
        disabled={loading}
      />

      {showSummary ? (
        <AuthBanner title="Faltan datos" message="Revisa los campos con error y vuelve a intentarlo." />
      ) : null}
      {message ? <AuthBanner title={message.title} message={message.message} /> : null}

      <Button
        label="Crear cuenta"
        loading={phase === 'registering'}
        loadingLabel="Creando cuenta..."
        onPress={handleRegister}
      />

      <GoogleButton
        disabled={loading}
        onDone={(outcome) => {
          // 'ok': la sesión cambia y esta pantalla redirige sola. '2fa': el login muestra el segundo paso.
          if (outcome === '2fa') router.dismissTo({ pathname: '/login', params: nextParams(next) });
        }}
      />

      <View style={styles.signIn}>
        <Text style={[Type.body, styles.center, { color: theme.text }]}>¿Ya tienes cuenta?</Text>
        <Button
          variant="text"
          label="Iniciar sesión"
          disabled={loading}
          onPress={() => router.dismissTo({ pathname: '/login', params: nextParams(next) })}
        />
      </View>
    </AuthScreen>
  );
}

const styles = StyleSheet.create({
  signIn: { gap: Spacing.one, marginTop: Spacing.two },
  center: { textAlign: 'center' },
});
