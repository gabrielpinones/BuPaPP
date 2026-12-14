import { useRouter } from 'expo-router';
import { CircleAlert, Eye, EyeOff, Info } from 'lucide-react-native';
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import {
  accountErrorMessage,
  AccountScreen,
  isPasswordValid,
  PasswordRequirements,
} from '@/components/account';
import { Banner, Button, Card, TextField } from '@/components/ui';
import { Spacing, Type } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { ApiError } from '@/services/api';
import { changePassword } from '@/services/authService';
import { useSession } from '@/services/session';

export default function ChangePasswordScreen() {
  const theme = useTheme();
  const router = useRouter();
  const { endLocalSession } = useSession();

  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [confirm, setConfirm] = useState('');
  const [show, setShow] = useState(false);
  const [currentError, setCurrentError] = useState<string>();
  const [nextError, setNextError] = useState<string>();
  const [confirmError, setConfirmError] = useState<string>();
  const [banner, setBanner] = useState<string>();
  const [loading, setLoading] = useState(false);

  const complete = current !== '' && next !== '' && confirm !== '';

  function validate() {
    const problems = {
      current: current === '' ? 'Ingresa tu contraseña actual.' : undefined,
      next: !isPasswordValid(next)
        ? 'La contraseña nueva no cumple los requisitos.'
        : next === current
          ? 'La contraseña nueva debe ser distinta de la actual.'
          : undefined,
      confirm: confirm !== next ? 'La confirmación no coincide con la contraseña nueva.' : undefined,
    };
    setCurrentError(problems.current);
    setNextError(problems.next);
    setConfirmError(problems.confirm);
    return !problems.current && !problems.next && !problems.confirm;
  }

  async function handleSubmit() {
    setBanner(undefined);
    if (!validate()) return;

    setLoading(true);
    try {
      await changePassword({ currentPassword: current, password: next, confirmPassword: confirm });
    } catch (error) {
      const message = accountErrorMessage(error, 'password');
      if (error instanceof ApiError && error.status === 401) setCurrentError(message);
      else setBanner(message);
      setLoading(false);
      return;
    }
    // El backend revocó todas las sesiones: se cierra la de este teléfono y se vuelve a entrar.
    await endLocalSession('Cambiaste tu contraseña. Inicia sesión con la nueva.');
    router.replace('/login');
  }

  return (
    <AccountScreen title="Cambiar contraseña">
      <Card>
        <View style={styles.info}>
          <Info size={24} color={theme.text} strokeWidth={2} aria-hidden />
          <Text style={[Type.body, styles.infoText, { color: theme.text }]}>
            Al cambiarla, cerraremos tu sesión en todos tus dispositivos.
          </Text>
        </View>
      </Card>

      <View style={styles.fields}>
        <TextField
          label="Contraseña actual"
          value={current}
          onChangeText={(value) => {
            setCurrent(value);
            setCurrentError(undefined);
          }}
          error={currentError}
          secureTextEntry={!show}
          autoCapitalize="none"
          autoComplete="current-password"
          textContentType="password"
        />
        <TextField
          label="Contraseña nueva"
          value={next}
          onChangeText={(value) => {
            setNext(value);
            setNextError(undefined);
          }}
          error={nextError}
          secureTextEntry={!show}
          autoCapitalize="none"
          autoComplete="new-password"
          textContentType="newPassword"
        />
        {next !== '' ? <PasswordRequirements password={next} /> : null}
        <TextField
          label="Repite la contraseña nueva"
          value={confirm}
          onChangeText={(value) => {
            setConfirm(value);
            setConfirmError(undefined);
          }}
          onBlur={() => {
            if (confirm !== '' && confirm !== next) {
              setConfirmError('La confirmación no coincide con la contraseña nueva.');
            }
          }}
          error={confirmError}
          secureTextEntry={!show}
          autoCapitalize="none"
          autoComplete="new-password"
          textContentType="newPassword"
        />
        <Button
          label={show ? 'Ocultar contraseñas' : 'Mostrar contraseñas'}
          icon={show ? EyeOff : Eye}
          variant="text"
          onPress={() => setShow((value) => !value)}
        />
        {banner ? <Banner variant="error" icon={CircleAlert} title={banner} /> : null}
        <Button
          label="Cambiar contraseña"
          loading={loading}
          loadingLabel="Cambiando…"
          disabled={!complete}
          hint={complete ? undefined : 'Completa los tres campos.'}
          onPress={handleSubmit}
        />
      </View>
    </AccountScreen>
  );
}

const styles = StyleSheet.create({
  info: { flexDirection: 'row', alignItems: 'flex-start', gap: Spacing.three },
  infoText: { flex: 1 },
  fields: { gap: Spacing.three },
});
