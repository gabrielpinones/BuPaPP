import { useState, type RefObject } from 'react';
import { Text } from 'react-native';

import { AuthBanner } from '@/components/auth/AuthBanner';
import { describeError, type AuthErrorInfo } from '@/components/auth/errors';
import type { RegisterPhase } from '@/components/auth/RegisterForm';
import { Button, CodeField } from '@/components/ui';
import { Type } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { RESEND_SECONDS, type useCountdown } from '@/lib/forms/useCountdown';
import { formatPhone, isCode } from '@/lib/forms/validation';
import { resendVerificationCode, verifyAccount } from '@/services/authService';

interface VerifyStepProps {
  identifier: string;
  isEmail: boolean;
  codeSent: boolean;
  countdown: ReturnType<typeof useCountdown>;
  busyRef: RefObject<boolean>;
  phase: RegisterPhase;
  setPhase: (phase: RegisterPhase) => void;
  message: AuthErrorInfo | null;
  setMessage: (message: AuthErrorInfo | null) => void;
  onCodeSent: () => void;
  onVerified: () => Promise<void>;
  onChangeIdentifier: () => void;
  onGuest: () => void;
}

/** Paso del código de verificación. El código vive aquí: cada vez que se abre el paso empieza vacío. */
export function VerifyStep({
  identifier,
  isEmail,
  codeSent,
  countdown,
  busyRef,
  phase,
  setPhase,
  message,
  setMessage,
  onCodeSent,
  onVerified,
  onChangeIdentifier,
  onGuest,
}: VerifyStepProps) {
  const theme = useTheme();
  const [code, setCode] = useState('');
  const [codeError, setCodeError] = useState<string | null>(null);
  const [resent, setResent] = useState(false);
  const loading = phase !== 'idle';

  const handleVerify = async (value: string) => {
    if (!isCode(value) || busyRef.current) return;
    busyRef.current = true;
    setPhase('verifying');
    setMessage(null);
    setCodeError(null);
    try {
      await verifyAccount(identifier, value);
    } catch (error) {
      const info = describeError(error, 'verify');
      if (info.kind === 'wrongCode') setCodeError(info.title);
      else setMessage(info);
      busyRef.current = false;
      setPhase('idle');
      return;
    }
    await onVerified();
  };

  const handleResend = async () => {
    if (busyRef.current) return;
    busyRef.current = true;
    setPhase('resending');
    setMessage(null);
    setResent(false);
    try {
      await resendVerificationCode(identifier);
      onCodeSent();
      setCode('');
      setCodeError(null);
      setResent(true);
    } catch (error) {
      const info = describeError(error, 'resend');
      if (info.kind === 'tooSoon') countdown.start(info.seconds ?? RESEND_SECONDS);
      else setMessage(info);
    } finally {
      busyRef.current = false;
      setPhase('idle');
    }
  };

  const target = isEmail ? identifier : formatPhone(identifier);

  return (
    <>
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
        onPress={onChangeIdentifier}
      />
      <Button variant="text" label="Continuar sin cuenta" disabled={loading} onPress={onGuest} />
    </>
  );
}
