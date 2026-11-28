import { Eye, EyeOff } from 'lucide-react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useRef, useState } from 'react';
import { Text } from 'react-native';

import { AuthBanner } from '@/components/auth/AuthBanner';
import { AuthScreen, TEXT_BUTTON_OFFSET } from '@/components/auth/AuthScreen';
import { describeError, type AuthErrorInfo } from '@/components/auth/errors';
import { MethodSwitch, type Method } from '@/components/auth/MethodSwitch';
import { nextParams, safeNext } from '@/components/auth/safeNext';
import { useCountdown } from '@/components/auth/useCountdown';
import {
  confirmProblem,
  emailProblem,
  formatPhone,
  passwordProblem,
  PASSWORD_HELP,
  PASSWORD_RULES,
  PHONE_HELP,
  phoneProblem,
  useFieldState,
} from '@/components/auth/validation';
import { Button, CodeField, TextField } from '@/components/ui';
import { Type } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import {
  confirmPhoneRecovery,
  forgotPassword,
  normalizeIdentifier,
  requestPhoneRecovery,
} from '@/services/authService';

type Step = 'form' | 'sent' | 'code';
type FieldName = 'email' | 'phone' | 'password' | 'confirm';

const RESEND_SECONDS = 60;

export default function RecoverScreen() {
  const router = useRouter();
  const theme = useTheme();
  const params = useLocalSearchParams<{ next?: string | string[] }>();
  const next = safeNext(params.next);

  const [method, setMethod] = useState<Method>('email');
  const [step, setStep] = useState<Step>('form');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [code, setCode] = useState('');
  const [codeError, setCodeError] = useState<string | null>(null);
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [message, setMessage] = useState<AuthErrorInfo | null>(null);
  const [loading, setLoading] = useState(false);
  const [resending, setResending] = useState(false);
  const [resent, setResent] = useState(false);
  const busy = useRef(false);
  const fields = useFieldState<FieldName>();
  const countdown = useCountdown();

  const isEmail = method === 'email';
  const cleanEmail = email.trim().toLowerCase();
  const cleanPhone = normalizeIdentifier(phone);

  const problems: Record<FieldName, string | null> = {
    email: emailProblem(email),
    phone: phoneProblem(phone),
    password: passwordProblem(password),
    confirm: confirmProblem(password, confirm),
  };
  const fieldError = (field: FieldName) =>
    fields.show(field) ? (problems[field] ?? undefined) : undefined;
  const hasProblems = Boolean(
    step === 'code'
      ? problems.password || problems.confirm
      : isEmail
        ? problems.email
        : problems.phone,
  );
  const showSummary = fields.attempted && hasProblems;

  const goBack = () => (router.canGoBack() ? router.back() : router.replace('/login'));
  const goLogin = (extra?: { identificador: string; aviso: 'contrasena' }) =>
    router.dismissTo({ pathname: '/login', params: { ...extra, ...nextParams(next) } });

  const changeMethod = (value: Method) => {
    setMethod(value);
    setStep('form');
    setMessage(null);
    setResent(false);
    fields.reset();
  };

  const backToForm = () => {
    setStep('form');
    setCode('');
    setCodeError(null);
    setPassword('');
    setConfirm('');
    setMessage(null);
    setResent(false);
    fields.reset();
  };

  // Pide el enlace (correo) o el código (teléfono). La respuesta del backend es la misma exista o no la cuenta.
  const handleRequest = async (isResend = false) => {
    if (!isResend) fields.attempt();
    if ((!isResend && hasProblems) || busy.current) return;
    busy.current = true;
    if (isResend) setResending(true);
    else setLoading(true);
    setMessage(null);
    try {
      if (isEmail) await forgotPassword(cleanEmail);
      else await requestPhoneRecovery(cleanPhone);
      countdown.start(RESEND_SECONDS);
      setResent(isResend);
      if (isResend) {
        setCode('');
        setCodeError(null);
      } else {
        // Paso nuevo: sus campos empiezan sin errores, aunque se haya intentado enviar el anterior.
        fields.reset();
        setStep(isEmail ? 'sent' : 'code');
      }
    } catch (error) {
      setMessage(describeError(error, 'recoveryRequest'));
    } finally {
      busy.current = false;
      setResending(false);
      setLoading(false);
    }
  };

  const handleConfirm = async () => {
    fields.attempt();
    if (busy.current) return;
    const codeInvalid = !/^\d{6}$/.test(code);
    if (codeInvalid) setCodeError('El código tiene 6 dígitos.');
    if (codeInvalid || problems.password || problems.confirm) return;
    busy.current = true;
    setLoading(true);
    setMessage(null);
    setCodeError(null);
    try {
      await confirmPhoneRecovery({
        phone: cleanPhone,
        code,
        password,
        confirmPassword: confirm,
      });
      goLogin({ identificador: cleanPhone, aviso: 'contrasena' });
    } catch (error) {
      const info = describeError(error, 'recoveryConfirm');
      if (info.kind === 'wrongCode') setCodeError(info.title);
      else setMessage(info);
    } finally {
      busy.current = false;
      setLoading(false);
    }
  };

  const resendButton = (label: string) => (
    <Button
      variant="secondary"
      label={label}
      loading={resending}
      disabled={countdown.seconds > 0}
      hint={countdown.seconds > 0 ? `Podrás pedir otro en ${countdown.seconds} s.` : undefined}
      onPress={() => handleRequest(true)}
    />
  );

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

  if (step === 'sent') {
    return (
      <AuthScreen title="Recuperar contraseña" onBack={goBack}>
        <AuthBanner
          variant="success"
          title="Revisa tu correo"
          message={`Si hay una cuenta con ${cleanEmail}, te enviamos un enlace para crear una contraseña nueva. Vence en 30 minutos. Revisa también el correo no deseado.`}
        />
        {message ? <AuthBanner title={message.title} message={message.message} /> : null}
        <Button label="Volver a iniciar sesión" onPress={() => goLogin()} />
        {resendButton('Enviar otro enlace')}
        <Button variant="text" label="Usar otro correo" disabled={resending} onPress={backToForm} />
      </AuthScreen>
    );
  }

  if (step === 'code') {
    return (
      <AuthScreen title="Contraseña nueva" onBack={backToForm}>
        <Text style={[Type.body, { color: theme.text }]}>
          Si hay una cuenta con {formatPhone(cleanPhone)}, te enviamos un código por SMS.
        </Text>
        {resent ? (
          <AuthBanner
            variant="success"
            title="Enviamos un código nuevo"
            message="Puede tardar un minuto en llegar."
          />
        ) : null}
        <CodeField
          label="Código de 6 dígitos"
          help="Vence en 10 minutos."
          value={code}
          onChangeText={(value) => {
            setCode(value);
            setCodeError(null);
          }}
          error={codeError ?? undefined}
          disabled={loading}
          autoFocus
        />
        <TextField
          label="Nueva contraseña"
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
          onSubmitEditing={handleConfirm}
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
        {showSummary ? (
          <AuthBanner title="Faltan datos" message="Revisa los campos con error y vuelve a intentarlo." />
        ) : null}
        {message ? <AuthBanner title={message.title} message={message.message} /> : null}
        <Button
          label="Guardar contraseña nueva"
          loading={loading}
          loadingLabel="Guardando..."
          onPress={handleConfirm}
        />
        {resendButton('Reenviar código')}
        <Button variant="text" label="Cambiar teléfono" disabled={loading || resending} onPress={backToForm} />
      </AuthScreen>
    );
  }

  return (
    <AuthScreen title="Recuperar contraseña" onBack={goBack}>
      <Text style={[Type.body, { color: theme.text }]}>Elige cómo recuperarla.</Text>
      <MethodSwitch label="Cómo recuperar tu contraseña" value={method} onChange={changeMethod} disabled={loading} />
      <Text style={[Type.body, { color: theme.textSecondary }]}>
        {isEmail
          ? 'Te enviaremos un enlace para crear una contraseña nueva.'
          : 'Te enviaremos un código por SMS para crear una contraseña nueva.'}
      </Text>
      {isEmail ? (
        <TextField
          key="email"
          label="Correo electrónico"
          required
          placeholder="nombre@correo.cl"
          value={email}
          onChangeText={(value) => {
            setEmail(value);
            fields.changed('email');
          }}
          onBlur={() => fields.left('email')}
          error={fieldError('email')}
          keyboardType="email-address"
          autoCapitalize="none"
          autoComplete="username"
          textContentType="username"
          autoCorrect={false}
          spellCheck={false}
          returnKeyType="send"
          onSubmitEditing={() => handleRequest()}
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
            fields.changed('phone');
          }}
          onBlur={() => fields.left('phone')}
          error={fieldError('phone')}
          keyboardType="phone-pad"
          autoComplete="tel"
          textContentType="telephoneNumber"
          autoCorrect={false}
          returnKeyType="send"
          onSubmitEditing={() => handleRequest()}
          editable={!loading}
        />
      )}
      {showSummary ? (
        <AuthBanner title="Faltan datos" message="Revisa el campo con error y vuelve a intentarlo." />
      ) : null}
      {message ? <AuthBanner title={message.title} message={message.message} /> : null}
      <Button
        label={isEmail ? 'Enviar enlace' : 'Enviar código'}
        loading={loading}
        loadingLabel="Enviando..."
        onPress={() => handleRequest()}
      />
    </AuthScreen>
  );
}
