import { Info, ShieldCheck, ShieldOff } from 'lucide-react-native';
import { useState } from 'react';
import { AccessibilityInfo, Linking, StyleSheet, Text, View } from 'react-native';

import {
  accountErrorMessage,
  AccountScreen,
  ReauthPasswordField,
  SetupStep,
  type AccountAction,
} from '@/components/account';
import { Banner, BANNER_ICONS, Button, Card, CodeField } from '@/components/ui';
import { Spacing, Type } from '@/constants/theme';
import { useCopyToClipboard } from '@/hooks/use-copy-to-clipboard';
import { useTheme } from '@/hooks/use-theme';
import { isCode } from '@/lib/forms/validation';
import { ApiError } from '@/services/api';
import {
  confirmTwoFactorSetup,
  disableTwoFactor,
  enableTwoFactor,
  type EnableTwoFactorResponse,
} from '@/services/authService';
import { useSession } from '@/services/session';

type Step = 'idle' | 'password' | 'setup' | 'disabling';

export default function SecurityScreen() {
  const theme = useTheme();
  const { user, refreshUser } = useSession();

  const [step, setStep] = useState<Step>('idle');
  const [password, setPassword] = useState('');
  const [passwordError, setPasswordError] = useState<string>();
  const [setup, setSetup] = useState<EnableTwoFactorResponse | null>(null);
  const [code, setCode] = useState('');
  const [codeError, setCodeError] = useState<string>();
  const [banner, setBanner] = useState<{ kind: 'success' | 'error'; title: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const clipboard = useCopyToClipboard();

  const enabled = user?.twoFactorEnabled === true;
  const usesGoogle = user?.authProvider === 'GOOGLE';

  function reset(next: Step = 'idle') {
    clipboard.reset();
    setStep(next);
    setPassword('');
    setPasswordError(undefined);
    setSetup(null);
    setCode('');
    setCodeError(undefined);
  }

  // 409: la verificación ya estaba activada o desactivada, o la configuración se perdió: se lee el
  // estado real y se vuelve al inicio. 401: el dato escrito no sirve, salvo la cuenta de Google.
  async function handleTwoFactorError(error: unknown, action: AccountAction, showFieldError: (message: string) => void) {
    const message = accountErrorMessage(error, action);
    if (error instanceof ApiError && error.status === 409) {
      await refreshUser().catch(() => {});
      reset();
      const alreadyOn = action === 'twoFactorConfirm' && error.message.includes('ya está activada');
      setBanner({ kind: alreadyOn ? 'success' : 'error', title: message });
    } else if (error instanceof ApiError && error.status === 401 && !message.includes('Google')) {
      showFieldError(message);
    } else {
      setBanner({ kind: 'error', title: message });
    }
  }

  async function handleStart() {
    if (password === '') {
      setPasswordError('Ingresa tu contraseña.');
      return;
    }
    setBanner(null);
    setBusy(true);
    try {
      const result = await enableTwoFactor({ password });
      setSetup(result);
      setPassword('');
      setStep('setup');
    } catch (error) {
      await handleTwoFactorError(error, 'twoFactorEnable', setPasswordError);
    } finally {
      setBusy(false);
    }
  }

  async function handleOpenApp() {
    if (!setup) return;
    try {
      await Linking.openURL(setup.keyUri);
    } catch {
      setBanner({
        kind: 'error',
        title: 'No encontramos una app de autenticación. Ingresa la clave a mano en tu app.',
      });
    }
  }

  async function handleCopySecret() {
    if (!setup) return;
    if (await clipboard.copy(setup.secret.replace(/\s/g, ''))) {
      setBanner(null);
      AccessibilityInfo.announceForAccessibility('Clave de configuración copiada.');
    } else {
      setBanner({
        kind: 'error',
        title: 'No pudimos copiar la clave. Selecciónala y cópiala a mano.',
      });
    }
  }

  async function handleConfirm(value: string) {
    if (busy) return;
    if (!isCode(value)) {
      setCodeError('Escribe el código de 6 dígitos.');
      return;
    }
    setBanner(null);
    setBusy(true);
    try {
      await confirmTwoFactorSetup(value);
      await refreshUser().catch(() => {});
      reset();
      setBanner({
        kind: 'success',
        title: 'Verificación en dos pasos activada. Desde ahora te pediremos un código al iniciar sesión.',
      });
    } catch (error) {
      await handleTwoFactorError(error, 'twoFactorConfirm', setCodeError);
    } finally {
      setBusy(false);
    }
  }

  async function handleDisable(value: string) {
    if (busy) return;
    if (!isCode(value)) {
      setCodeError('Escribe el código de 6 dígitos.');
      return;
    }
    setBanner(null);
    setBusy(true);
    try {
      await disableTwoFactor(value);
      await refreshUser().catch(() => {});
      reset();
      setBanner({ kind: 'success', title: 'Verificación en dos pasos desactivada.' });
    } catch (error) {
      await handleTwoFactorError(error, 'twoFactorDisable', setCodeError);
    } finally {
      setBusy(false);
    }
  }

  const StateIcon = enabled ? ShieldCheck : ShieldOff;

  return (
    <AccountScreen title="Verificación en dos pasos">
      {banner ? <Banner variant={banner.kind} icon={BANNER_ICONS[banner.kind]} title={banner.title} /> : null}

      <Card>
        <View style={styles.state}>
          <StateIcon size={28} color={theme.text} strokeWidth={2} aria-hidden />
          <Text role="heading" aria-level={2} style={[Type.heading, { color: theme.text }]}>
            {enabled ? 'Activada' : 'Desactivada'}
          </Text>
        </View>
        <Text style={[Type.body, { color: theme.text }]}>
          Además de tu contraseña, te pediremos un código de tu app de autenticación al iniciar sesión.
        </Text>
      </Card>

      {!enabled && usesGoogle && step === 'idle' ? (
        <Card>
          <View style={styles.state}>
            <Info size={24} color={theme.text} strokeWidth={2} aria-hidden />
            <Text style={[Type.body, styles.flex, { color: theme.text }]}>
              Por ahora no puedes activar la verificación en dos pasos si entras con Google.
            </Text>
          </View>
        </Card>
      ) : null}

      {!enabled && !usesGoogle && step === 'idle' ? (
        <Button label="Activar verificación" onPress={() => setStep('password')} />
      ) : null}

      {step === 'password' && !enabled ? (
        <View style={styles.block}>
          <ReauthPasswordField
            value={password}
            onChangeText={(value) => {
              setPassword(value);
              setPasswordError(undefined);
            }}
            error={passwordError}
            autoFocus
          />
          <Button label="Continuar" loading={busy} loadingLabel="Preparando…" onPress={handleStart} />
          <Button label="Cancelar" variant="text" disabled={busy} onPress={() => reset()} />
        </View>
      ) : null}

      {step === 'setup' && setup && !enabled ? (
        <SetupStep
          secret={setup.secret}
          keyUri={setup.keyUri}
          copied={clipboard.copied}
          code={code}
          codeError={codeError}
          busy={busy}
          onOpenApp={handleOpenApp}
          onCopySecret={handleCopySecret}
          onCodeChange={(value) => {
            setCode(value);
            setCodeError(undefined);
          }}
          onConfirm={handleConfirm}
          onCancel={() => reset()}
        />
      ) : null}

      {enabled && step === 'idle' ? (
        <Button label="Desactivar verificación" variant="secondary" onPress={() => setStep('disabling')} />
      ) : null}

      {enabled && step === 'disabling' ? (
        <View style={styles.block}>
          <CodeField
            label="Código de tu app de autenticación"
            help="Escribe el código actual para desactivarla."
            value={code}
            onChangeText={(value) => {
              setCode(value);
              setCodeError(undefined);
            }}
            onComplete={handleDisable}
            error={codeError}
            disabled={busy}
            autoFocus
          />
          <Button
            label="Desactivar verificación"
            destructive
            loading={busy}
            loadingLabel="Desactivando…"
            onPress={() => handleDisable(code)}
          />
          <Button label="Cancelar" variant="text" disabled={busy} onPress={() => reset()} />
        </View>
      ) : null}
    </AccountScreen>
  );
}

const styles = StyleSheet.create({
  state: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three },
  flex: { flex: 1 },
  block: { gap: Spacing.three },
});
