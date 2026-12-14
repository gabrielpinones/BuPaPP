import { useRouter } from 'expo-router';
import { Trash2 } from 'lucide-react-native';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Banner, BANNER_ICONS, Button, CodeField, ConfirmDialog } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { ApiError } from '@/services/api';
import { deleteAccount } from '@/services/meService';
import { useSession } from '@/services/session';

import {
  buildDeleteAccountBody,
  deleteAccountError,
  type DeleteAccountBodyResult,
} from './deleteAccountRules';
import { GoogleReauthButton } from './GoogleReauthButton';
import { ReauthPasswordField } from './ReauthPasswordField';

type FieldErrors = { password?: string; idToken?: string; code?: string; form?: string };

/** Eliminación de la cuenta: pide clave (o confirmar con Google) y código 2FA, confirma y cierra la sesión local. */
export function DeleteAccountSection() {
  const router = useRouter();
  const { user, endLocalSession } = useSession();
  const [password, setPassword] = useState('');
  const [idToken, setIdToken] = useState('');
  const [code, setCode] = useState('');
  const [errors, setErrors] = useState<FieldErrors>({});
  const [pending, setPending] = useState<DeleteAccountBodyResult | null>(null);
  const [busy, setBusy] = useState(false);

  const usesGoogle = user?.authProvider === 'GOOGLE';
  const twoFactorOn = user?.twoFactorEnabled === true;

  function edit<K extends keyof FieldErrors>(set: (value: string) => void, field: K) {
    return (value: string) => {
      set(value);
      setErrors((current) => ({ ...current, [field]: undefined, form: undefined }));
    };
  }

  function handleAsk() {
    const result = buildDeleteAccountBody(user ?? {}, { password, idToken, code });
    if (!result.ok) {
      setErrors(result.errors);
      return;
    }
    setErrors({});
    setPending(result);
  }

  async function handleConfirm() {
    if (!pending?.ok || busy) return;
    setBusy(true);
    try {
      await deleteAccount(pending.body);
    } catch (error) {
      const failure =
        error instanceof ApiError
          ? { status: error.status, code: error.code, message: error.message }
          : { status: -1 };
      const view = deleteAccountError(failure, user ?? {});
      // Un ID token rechazado no sirve para reintentar: hay que confirmar con Google de nuevo.
      if (view.field === 'idToken') setIdToken('');
      setErrors({ [view.field]: view.message });
      setPending(null);
      setBusy(false);
      return;
    }
    // El usuario ya no existe en el backend: /auth/logout fallaría, así que solo se limpia la sesión local.
    await endLocalSession('Tu cuenta fue eliminada.');
    router.replace('/login');
  }

  return (
    <View style={styles.fields}>
      <Banner
        variant="error"
        icon={BANNER_ICONS.error}
        title="Se elimina todo y no se puede deshacer"
        message="Borramos tu perfil, favoritos, historial de viajes, avisos y sesiones abiertas. Es inmediato."
      />

      {usesGoogle ? (
        <GoogleReauthButton
          confirmed={idToken !== ''}
          onToken={edit(setIdToken, 'idToken')}
          error={errors.idToken}
          disabled={busy}
        />
      ) : (
        <ReauthPasswordField
          value={password}
          onChangeText={edit(setPassword, 'password')}
          error={errors.password}
        />
      )}

      {twoFactorOn ? (
        <CodeField
          label="Código de verificación"
          help="El de 6 dígitos de tu app de autenticación."
          value={code}
          onChangeText={edit(setCode, 'code')}
          error={errors.code}
          disabled={busy}
        />
      ) : null}

      {errors.form ? <Banner variant="error" icon={BANNER_ICONS.error} title={errors.form} /> : null}

      <Button label="Eliminar mi cuenta" icon={Trash2} destructive onPress={handleAsk} />

      <ConfirmDialog
        visible={pending !== null}
        destructive
        icon={Trash2}
        title="¿Eliminar tu cuenta?"
        message="Perderás tu perfil, favoritos e historial. No hay forma de recuperarlos."
        confirmLabel="Eliminar mi cuenta"
        loading={busy}
        onConfirm={handleConfirm}
        onCancel={() => setPending(null)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  fields: { gap: Spacing.three },
});
