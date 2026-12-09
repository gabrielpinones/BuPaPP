<<<<<<< HEAD
import { CircleAlert, CircleCheck, ExternalLink, Info, ShieldCheck, ShieldOff } from 'lucide-react-native';
import { useState } from 'react';
import { Linking, Platform, StyleSheet, Text, View } from 'react-native';

import { accountErrorMessage, AccountScreen } from '@/components/account';
import { Banner, Button, Card, CodeField, TextField } from '@/components/ui';
import { Fonts, Spacing, Type } from '@/constants/theme';
=======
import * as Clipboard from 'expo-clipboard';
import {
  Check,
  ChevronDown,
  ChevronUp,
  CircleAlert,
  CircleCheck,
  Copy,
  ExternalLink,
  Info,
  ShieldCheck,
  ShieldOff,
} from 'lucide-react-native';
import { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Linking, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import QRCode from 'react-native-qrcode-svg';

import { accountErrorMessage, AccountScreen, useFocusRing } from '@/components/account';
import { Banner, Button, Card, CodeField, TextField } from '@/components/ui';
import { Fonts, Palette, Radius, Spacing, Touch, Type } from '@/constants/theme';
>>>>>>> origin/front/pasajero
import { useTheme } from '@/hooks/use-theme';
import { ApiError } from '@/services/api';
import {
  confirmTwoFactorSetup,
  disableTwoFactor,
  enableTwoFactor,
  type EnableTwoFactorResponse,
} from '@/services/authService';
import { useSession } from '@/services/session';

type Step = 'idle' | 'password' | 'setup' | 'disabling';

// «ABCDEFGHIJKLMNOP...» → «ABCD EFGH IJKL MNOP» en dos líneas de cuatro grupos.
function groupSecret(secret: string) {
  const groups = secret.replace(/\s/g, '').match(/.{1,4}/g) ?? [];
  const lines: string[] = [];
  for (let index = 0; index < groups.length; index += 4) lines.push(groups.slice(index, index + 4).join(' '));
  return lines.join('\n');
}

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
<<<<<<< HEAD
=======
  const [copied, setCopied] = useState(false);
  const [showQr, setShowQr] = useState(Platform.OS === 'web');
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const qrFocus = useFocusRing();
>>>>>>> origin/front/pasajero

  const enabled = user?.twoFactorEnabled === true;
  const usesGoogle = user?.authProvider === 'GOOGLE';

<<<<<<< HEAD
  function reset(next: Step = 'idle') {
=======
  useEffect(() => {
    return () => {
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    };
  }, []);

  function clearCopyFeedback() {
    if (copyTimerRef.current) {
      clearTimeout(copyTimerRef.current);
      copyTimerRef.current = null;
    }
    setCopied(false);
  }

  function reset(next: Step = 'idle') {
    clearCopyFeedback();
    setShowQr(Platform.OS === 'web');
>>>>>>> origin/front/pasajero
    setStep(next);
    setPassword('');
    setPasswordError(undefined);
    setSetup(null);
    setCode('');
    setCodeError(undefined);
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
      const message = accountErrorMessage(error, 'twoFactorEnable');
      if (error instanceof ApiError && error.status === 409) {
        await refreshUser().catch(() => {});
        reset();
        setBanner({ kind: 'error', title: message });
      } else if (error instanceof ApiError && error.status === 401 && !message.includes('Google')) {
        setPasswordError(message);
      } else {
        setBanner({ kind: 'error', title: message });
      }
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

<<<<<<< HEAD
=======
  async function handleCopySecret() {
    if (!setup) return;
    try {
      const ok = await Clipboard.setStringAsync(setup.secret.replace(/\s/g, ''));
      if (!ok) throw new Error('clipboard');
      setBanner(null);
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
      setCopied(true);
      AccessibilityInfo.announceForAccessibility('Clave de configuración copiada.');
      copyTimerRef.current = setTimeout(() => {
        copyTimerRef.current = null;
        setCopied(false);
      }, 2000);
    } catch {
      setBanner({
        kind: 'error',
        title: 'No pudimos copiar la clave. Selecciónala y cópiala a mano.',
      });
    }
  }

>>>>>>> origin/front/pasajero
  async function handleConfirm(value: string) {
    if (busy) return;
    if (!/^\d{6}$/.test(value)) {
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
      const message = accountErrorMessage(error, 'twoFactorConfirm');
      if (error instanceof ApiError && error.status === 409) {
        // Ya estaba activada, o la configuración se perdió: se lee el estado real y se vuelve al inicio.
        await refreshUser().catch(() => {});
        reset();
        setBanner({ kind: error.message.includes('ya está activada') ? 'success' : 'error', title: message });
      } else if (error instanceof ApiError && error.status === 401) {
        setCodeError(message);
      } else {
        setBanner({ kind: 'error', title: message });
      }
    } finally {
      setBusy(false);
    }
  }

  async function handleDisable(value: string) {
    if (busy) return;
    if (!/^\d{6}$/.test(value)) {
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
      const message = accountErrorMessage(error, 'twoFactorDisable');
      if (error instanceof ApiError && error.status === 401) setCodeError(message);
      else if (error instanceof ApiError && error.status === 409) {
        await refreshUser().catch(() => {});
        reset();
        setBanner({ kind: 'error', title: message });
      } else setBanner({ kind: 'error', title: message });
    } finally {
      setBusy(false);
    }
  }

  const StateIcon = enabled ? ShieldCheck : ShieldOff;

  return (
    <AccountScreen title="Verificación en dos pasos">
      {banner ? (
        <Banner
          variant={banner.kind}
          icon={banner.kind === 'success' ? CircleCheck : CircleAlert}
          title={banner.title}
        />
      ) : null}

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
          <TextField
            label="Tu contraseña"
            help="La pedimos para confirmar que eres tú."
            value={password}
            onChangeText={(value) => {
              setPassword(value);
              setPasswordError(undefined);
            }}
            error={passwordError}
            secureTextEntry
            autoCapitalize="none"
            autoComplete="current-password"
            textContentType="password"
            autoFocus
          />
          <Button label="Continuar" loading={busy} loadingLabel="Preparando…" onPress={handleStart} />
          <Button label="Cancelar" variant="text" disabled={busy} onPress={() => reset()} />
        </View>
      ) : null}

      {step === 'setup' && setup && !enabled ? (
        <View style={styles.block}>
          <Text role="heading" aria-level={2} style={[Type.heading, { color: theme.text }]}>
            Paso 1: agrega VoyBus a tu app de autenticación
          </Text>
          {Platform.OS === 'web' ? null : (
            <Button label="Abrir en mi app de autenticación" icon={ExternalLink} onPress={handleOpenApp} />
          )}
          <Text style={[Type.body, { color: theme.text }]}>
            {Platform.OS === 'web' ? 'Ingresa' : 'Si no se abre, ingresa'} esta clave a mano en tu app.
            Elige «Ingresar clave de configuración» y el tipo «Basada en tiempo».
          </Text>
          <Card>
            <Text style={[Type.label, { color: theme.textSecondary }]}>Clave de configuración</Text>
            <Text selectable style={[Type.heading, styles.secret, { color: theme.text }]}>
              {groupSecret(setup.secret)}
            </Text>
          </Card>
<<<<<<< HEAD
=======
          <Button
            variant="secondary"
            label={copied ? 'Clave copiada' : 'Copiar clave'}
            icon={copied ? Check : Copy}
            onPress={handleCopySecret}
          />
          <View style={styles.qrSection}>
            <Pressable
              accessibilityRole="button"
              accessibilityState={{ expanded: showQr }}
              onPress={() => setShowQr((open) => !open)}
              {...qrFocus.handlers}
              style={({ pressed }) => [
                styles.qrToggle,
                pressed && styles.qrTogglePressed,
                qrFocus.ringStyle,
              ]}
            >
              <Text style={[Type.bodyStrong, styles.flex, { color: theme.text }]}>
                ¿Usas otro dispositivo?
              </Text>
              {showQr ? (
                <ChevronUp size={20} color={theme.text} strokeWidth={2} aria-hidden />
              ) : (
                <ChevronDown size={20} color={theme.text} strokeWidth={2} aria-hidden />
              )}
            </Pressable>
            {showQr ? (
              <Card>
                <Text style={[Type.body, { color: theme.text }]}>
                  Escanéalo con la app de autenticación de tu otro teléfono.
                </Text>
                {/* El QR mantiene contraste fijo (ink sobre smoke) en ambos temas para escanearse sin fallos. */}
                <View style={styles.qrFrame}>
                  <View
                    accessible
                    accessibilityRole="image"
                    accessibilityLabel="Código QR de configuración para tu app de autenticación"
                    style={styles.qrBox}
                  >
                    <QRCode
                      value={setup.keyUri}
                      size={200}
                      color={Palette.ink}
                      backgroundColor={Palette.smoke}
                      quietZone={12}
                    />
                  </View>
                </View>
              </Card>
            ) : null}
          </View>
>>>>>>> origin/front/pasajero
          <Text role="heading" aria-level={2} style={[Type.heading, { color: theme.text }]}>
            Paso 2: escribe el código que muestra la app
          </Text>
          <CodeField
            label="Código de 6 dígitos"
            value={code}
            onChangeText={(value) => {
              setCode(value);
              setCodeError(undefined);
            }}
            onComplete={handleConfirm}
            error={codeError}
            disabled={busy}
          />
          <Button
            label="Activar verificación"
            loading={busy}
            loadingLabel="Activando…"
            onPress={() => handleConfirm(code)}
          />
          <Button label="Cancelar" variant="text" disabled={busy} onPress={() => reset()} />
        </View>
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
  secret: { fontFamily: Fonts.mono, letterSpacing: 1 },
<<<<<<< HEAD
=======
  qrSection: { gap: Spacing.two },
  qrToggle: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.two,
    minHeight: Touch.min,
    paddingVertical: Spacing.two,
    paddingHorizontal: Spacing.one,
    borderRadius: Radius.sm,
  },
  qrTogglePressed: { transform: [{ scale: 0.99 }] },
  qrFrame: { alignItems: 'center', paddingVertical: Spacing.two },
  qrBox: { backgroundColor: Palette.smoke, borderRadius: Radius.sm, overflow: 'hidden' },
>>>>>>> origin/front/pasajero
});
