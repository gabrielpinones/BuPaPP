import { Eye, EyeOff } from 'lucide-react-native';
import { useState, type RefObject } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { AuthBanner } from '@/components/auth/AuthBanner';
import { TEXT_BUTTON_OFFSET } from '@/components/auth/AuthScreen';
import { describeError, type AuthErrorInfo } from '@/components/auth/errors';
import { GoogleButton } from '@/components/auth/GoogleButton';
import { MethodSwitch, type Method } from '@/components/auth/MethodSwitch';
import { TermsCheckbox } from '@/components/auth/TermsCheckbox';
import { Button, TextField } from '@/components/ui';
import { Spacing, Type } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { newPasswordProps } from '@/lib/forms/newPasswordProps';
import {
  confirmProblem,
  emailProblem,
  nameProblem,
  passwordProblem,
  PASSWORD_HELP,
  PHONE_HELP,
  phoneProblem,
  useFieldState,
} from '@/lib/forms/validation';
import { normalizeIdentifier, registerAccount, registerPhone } from '@/services/authService';

export type RegisterPhase = 'idle' | 'registering' | 'verifying' | 'entering' | 'resending' | 'guest';
type FieldName = 'name' | 'email' | 'phone' | 'password' | 'confirm' | 'terms';

/** Datos del registro. Los guarda la pantalla para conservarlos al volver desde la verificación. */
export function useRegisterForm(pending: string | null) {
  const [method, setMethod] = useState<Method>(pending && !pending.includes('@') ? 'phone' : 'email');
  const [name, setName] = useState('');
  const [email, setEmail] = useState(pending?.includes('@') ? pending : '');
  const [phone, setPhone] = useState(pending && !pending.includes('@') ? pending : '');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [accepted, setAccepted] = useState(false);
  const fields = useFieldState<FieldName>();

  const isEmail = method === 'email';
  const identifier = isEmail ? email.trim().toLowerCase() : normalizeIdentifier(phone);

  return {
    method,
    setMethod,
    name,
    setName,
    email,
    setEmail,
    phone,
    setPhone,
    password,
    setPassword,
    confirm,
    setConfirm,
    showPassword,
    setShowPassword,
    accepted,
    setAccepted,
    fields,
    isEmail,
    identifier,
  };
}

interface RegisterFormProps {
  form: ReturnType<typeof useRegisterForm>;
  busyRef: RefObject<boolean>;
  phase: RegisterPhase;
  setPhase: (phase: RegisterPhase) => void;
  message: AuthErrorInfo | null;
  setMessage: (message: AuthErrorInfo | null) => void;
  onRegistered: () => void;
  onLogin: () => void;
}

export function RegisterForm({
  form,
  busyRef,
  phase,
  setPhase,
  message,
  setMessage,
  onRegistered,
  onLogin,
}: RegisterFormProps) {
  const theme = useTheme();
  const [identifierError, setIdentifierError] = useState<string | null>(null);
  const { name, email, phone, password, confirm, showPassword, accepted, fields, isEmail, identifier } = form;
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

  const changeMethod = (value: Method) => {
    form.setMethod(value);
    setIdentifierError(null);
    setMessage(null);
  };

  const handleRegister = async () => {
    fields.attempt();
    if (hasProblems || busyRef.current) return;
    busyRef.current = true;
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
      onRegistered();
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
      busyRef.current = false;
      setPhase('idle');
    }
  };

  const showSummary = fields.attempted && hasProblems;
  const passwordProps = newPasswordProps(showPassword, loading);

  return (
    <>
      <Text style={[Type.label, { color: theme.text }]}>Cómo quieres registrarte</Text>
      <MethodSwitch label="Cómo quieres registrarte" value={form.method} onChange={changeMethod} disabled={loading} />

      <TextField
        label="Nombre"
        required
        placeholder="Tu nombre completo"
        value={name}
        onChangeText={(value) => {
          form.setName(value);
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
            form.setEmail(value);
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
            form.setPhone(value);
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
          form.setPassword(value);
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
          form.setConfirm(value);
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
        onPress={() => form.setShowPassword((value) => !value)}
      />
      <TermsCheckbox
        checked={accepted}
        onChange={(value) => {
          form.setAccepted(value);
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
          if (outcome === '2fa') onLogin();
        }}
      />

      <View style={styles.signIn}>
        <Text style={[Type.body, styles.center, { color: theme.text }]}>¿Ya tienes cuenta?</Text>
        <Button variant="text" label="Iniciar sesión" disabled={loading} onPress={onLogin} />
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  signIn: { gap: Spacing.one, marginTop: Spacing.two },
  center: { textAlign: 'center' },
});
