import { Mail } from 'lucide-react-native';
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Banner, BANNER_ICONS, Button, CodeField, TextField } from '@/components/ui';
import { Spacing, Type } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { RESEND_SECONDS, useCountdown } from '@/lib/forms/useCountdown';
import { isCode, isEmail } from '@/lib/forms/validation';
import { ApiError } from '@/services/api';
import { requestEmailChange, verifyEmailChange } from '@/services/meService';
import { useSession } from '@/services/session';

import { accountErrorMessage } from './errors';
import { ReauthPasswordField } from './ReauthPasswordField';
import { SectionTitle } from './SectionTitle';

type EmailStep = 'idle' | 'form' | 'code';

export interface EmailChangeSectionProps {
  /** Correo nuevo escrito. Lo guarda la pantalla: si no está vacío, hay cambios sin guardar. */
  newEmail: string;
  onNewEmailChange: (value: string) => void;
  /** Aviso de éxito cuando el correo nuevo queda confirmado. */
  onNotice: (notice: { kind: 'success'; title: string }) => void;
}

/** Cambio de correo en dos pasos: correo nuevo con la contraseña y luego el código que llega a ese correo. */
export function EmailChangeSection({ newEmail, onNewEmailChange: setNewEmail, onNotice }: EmailChangeSectionProps) {
  const theme = useTheme();
  const { user, refreshUser } = useSession();
  const [emailStep, setEmailStep] = useState<EmailStep>('idle');
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [emailBusy, setEmailBusy] = useState(false);
  const [emailFieldError, setEmailFieldError] = useState<string>();
  const [passwordError, setPasswordError] = useState<string>();
  const [codeError, setCodeError] = useState<string>();
  const [emailBanner, setEmailBanner] = useState<string>();
  const countdown = useCountdown();

  const usesGoogle = user?.authProvider === 'GOOGLE';

  function resetEmailFlow() {
    setEmailStep('idle');
    setNewEmail('');
    setPassword('');
    setCode('');
    setEmailFieldError(undefined);
    setPasswordError(undefined);
    setCodeError(undefined);
    setEmailBanner(undefined);
    countdown.start(0);
  }

  async function handleRequestCode(resend = false) {
    const email = newEmail.trim().toLowerCase();
    setEmailBanner(undefined);
    if (!resend) {
      const emailProblem = !isEmail(email)
        ? 'Ingresa un correo válido.'
        : email === user?.email
          ? 'El correo nuevo es igual al actual.'
          : undefined;
      const passwordProblem = password === '' ? 'Ingresa tu contraseña.' : undefined;
      setEmailFieldError(emailProblem);
      setPasswordError(passwordProblem);
      if (emailProblem || passwordProblem) return;
    }

    setEmailBusy(true);
    try {
      await requestEmailChange({ newEmail: email, password });
      setNewEmail(email);
      setCode('');
      setCodeError(undefined);
      countdown.start(RESEND_SECONDS);
      setEmailStep('code');
    } catch (error) {
      const message = accountErrorMessage(error, 'emailRequest');
      if (resend) setEmailBanner(message);
      else if (error instanceof ApiError && error.status === 401) setPasswordError(message);
      else if (error instanceof ApiError && (error.status === 409 || error.status === 400)) {
        setEmailFieldError(message);
      } else setEmailBanner(message);
    } finally {
      setEmailBusy(false);
    }
  }

  async function handleVerifyCode(value: string) {
    if (emailBusy) return;
    if (!isCode(value)) {
      setCodeError('Escribe el código de 6 dígitos.');
      return;
    }
    setCodeError(undefined);
    setEmailBusy(true);
    const confirmedEmail = newEmail;
    try {
      await verifyEmailChange(value);
      await refreshUser();
      resetEmailFlow();
      onNotice({ kind: 'success', title: `Tu correo ahora es ${confirmedEmail}` });
    } catch (error) {
      const message = accountErrorMessage(error, 'emailVerify');
      if (error instanceof ApiError && error.status === 401) setCodeError(message);
      else setEmailBanner(message);
    } finally {
      setEmailBusy(false);
    }
  }

  const resendHint =
    countdown.seconds > 0 ? `Podrás pedir otro código en ${countdown.seconds} s.` : undefined;

  return (
    <View style={styles.fields}>
      <SectionTitle>Correo</SectionTitle>
      <Text style={[Type.body, { color: theme.text }]}>{user?.email ?? 'Sin correo'}</Text>

      {usesGoogle ? (
        <Text style={[Type.body, { color: theme.textSecondary }]}>
          Tu correo viene de tu cuenta de Google. No se puede cambiar aquí.
        </Text>
      ) : null}

      {!usesGoogle && emailStep === 'idle' ? (
        <Button
          label={user?.email ? 'Cambiar correo' : 'Agregar correo'}
          icon={Mail}
          variant="secondary"
          onPress={() => setEmailStep('form')}
        />
      ) : null}

      {!usesGoogle && emailStep === 'form' ? (
        <>
          <TextField
            label="Correo nuevo"
            value={newEmail}
            onChangeText={(value) => {
              setNewEmail(value);
              setEmailFieldError(undefined);
            }}
            error={emailFieldError}
            keyboardType="email-address"
            autoCapitalize="none"
            autoComplete="email"
            autoCorrect={false}
            textContentType="emailAddress"
          />
          <ReauthPasswordField
            value={password}
            onChangeText={(value) => {
              setPassword(value);
              setPasswordError(undefined);
            }}
            error={passwordError}
          />
          {emailBanner ? <Banner variant="error" icon={BANNER_ICONS.error} title={emailBanner} /> : null}
          <Button
            label="Enviar código"
            loading={emailBusy}
            loadingLabel="Enviando…"
            onPress={() => handleRequestCode()}
          />
          <Button label="Cancelar" variant="text" disabled={emailBusy} onPress={resetEmailFlow} />
        </>
      ) : null}

      {!usesGoogle && emailStep === 'code' ? (
        <>
          <Text style={[Type.body, { color: theme.text }]}>
            Enviamos un código de 6 dígitos a {newEmail}. Vence en 15 minutos.
          </Text>
          <CodeField
            label="Código de verificación"
            value={code}
            onChangeText={(value) => {
              setCode(value);
              setCodeError(undefined);
            }}
            onComplete={handleVerifyCode}
            error={codeError}
            disabled={emailBusy}
            autoFocus
          />
          {emailBanner ? <Banner variant="error" icon={BANNER_ICONS.error} title={emailBanner} /> : null}
          <Button
            label="Confirmar correo"
            loading={emailBusy}
            loadingLabel="Confirmando…"
            onPress={() => handleVerifyCode(code)}
          />
          <Button
            label="Reenviar código"
            variant="secondary"
            disabled={countdown.seconds > 0 || emailBusy}
            hint={resendHint}
            onPress={() => handleRequestCode(true)}
          />
          <Button
            label="Usar otro correo"
            variant="text"
            disabled={emailBusy}
            onPress={() => {
              setCode('');
              setCodeError(undefined);
              setEmailBanner(undefined);
              setEmailStep('form');
            }}
          />
        </>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  fields: { gap: Spacing.three },
});
