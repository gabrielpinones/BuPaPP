import { Redirect, useLocalSearchParams, useRouter, type Href } from 'expo-router';
import { useRef, useState } from 'react';

import { AuthScreen } from '@/components/auth/AuthScreen';
import { describeError, type AuthErrorInfo } from '@/components/auth/errors';
import { RegisterForm, useRegisterForm, type RegisterPhase } from '@/components/auth/RegisterForm';
import { nextParams, safeNext } from '@/components/auth/safeNext';
import '@/components/passenger/session-cleanup';
import { VerifyStep } from '@/components/auth/VerifyStep';
import { RESEND_SECONDS, useCountdown } from '@/lib/forms/useCountdown';
import { useSession } from '@/services/session';

type Step = 'form' | 'verify';

export default function RegisterScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ next?: string | string[]; verificar?: string | string[] }>();
  const { status, signIn, continueAsGuest } = useSession();

  const next = safeNext(params.next);
  // `verificar` viene del login con una cuenta sin verificar: se abre directo el paso del código.
  const pending =
    typeof params.verificar === 'string' && params.verificar.length > 0
      ? params.verificar.slice(0, 254)
      : null;

  const form = useRegisterForm(pending);
  const [step, setStep] = useState<Step>(pending ? 'verify' : 'form');
  const [codeSent, setCodeSent] = useState(false);
  const [message, setMessage] = useState<AuthErrorInfo | null>(null);
  // Estado de la llamada en curso, compartido por los dos pasos: volver al formulario no la cancela.
  const [phase, setPhase] = useState<RegisterPhase>('idle');
  const busy = useRef(false);
  const countdown = useCountdown();

  // Quien ya tiene una cuenta abierta no necesita registrarse: va al destino (también justo después del
  // ingreso automático, cuando la sesión pasa a user).
  if (status === 'user' || status === 'driver' || status === 'admin') {
    return <Redirect href={next as Href} />;
  }

  const goBack = () => (router.canGoBack() ? router.back() : router.replace('/login'));
  const goLogin = () => router.dismissTo({ pathname: '/login', params: nextParams(next) });

  const codeWasSent = () => {
    countdown.start(RESEND_SECONDS);
    setCodeSent(true);
  };

  const backToForm = () => {
    setStep('form');
    setMessage(null);
  };

  // Cuenta verificada: con la contraseña en memoria se inicia sesión sola. Si no se puede, vuelve al login.
  const handleVerified = async () => {
    if (form.password) {
      setPhase('entering');
      try {
        // 'ok': la sesión cambia y esta pantalla redirige al destino sola.
        if ((await signIn(form.identifier, form.password)) === 'ok') return;
      } catch {
        // Se sigue al login con el identificador escrito.
      }
    }
    router.dismissTo({
      pathname: '/login',
      params: { identificador: form.identifier, aviso: 'verificada', ...nextParams(next) },
    });
  };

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

  const request = { busyRef: busy, phase, setPhase, message, setMessage };

  if (step === 'verify') {
    return (
      <AuthScreen
        title={form.isEmail ? 'Verifica tu correo' : 'Verifica tu teléfono'}
        onBack={pending ? goBack : backToForm}
      >
        <VerifyStep
          {...request}
          identifier={form.identifier}
          isEmail={form.isEmail}
          codeSent={codeSent}
          countdown={countdown}
          onCodeSent={codeWasSent}
          onVerified={handleVerified}
          onChangeIdentifier={backToForm}
          onGuest={handleGuest}
        />
      </AuthScreen>
    );
  }

  return (
    <AuthScreen title="Crear cuenta" onBack={goBack}>
      <RegisterForm
        {...request}
        form={form}
        onRegistered={() => {
          codeWasSent();
          setStep('verify');
        }}
        onLogin={goLogin}
      />
    </AuthScreen>
  );
}
