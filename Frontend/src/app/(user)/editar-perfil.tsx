import { usePreventRemove, useRouter } from 'expo-router';
import { LogOut } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { accountErrorMessage, AccountScreen, EmailChangeSection, PhotoSection } from '@/components/account';
import { Banner, BANNER_ICONS, Button, ConfirmDialog, TextField } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { nameIssue } from '@/lib/forms/validation';
import { ApiError } from '@/services/api';
import { updateProfile } from '@/services/meService';
import { useSession } from '@/services/session';

const ALIAS_RE = /^[A-Za-z0-9]{1,15}$/;

type Notice = { kind: 'success' | 'error'; title: string };

function validateName(value: string) {
  const issue = nameIssue(value);
  if (issue === 'short' || issue === 'long') return 'El nombre debe tener entre 2 y 50 caracteres.';
  if (issue === 'chars') return 'El nombre solo puede tener letras, espacios, apóstrofos y guiones.';
  return undefined;
}

function validateAlias(value: string) {
  const alias = value.trim();
  if (alias !== '' && !ALIAS_RE.test(alias)) {
    return 'El alias debe tener de 1 a 15 letras o números, sin espacios.';
  }
  return undefined;
}

export default function EditProfileScreen() {
  const router = useRouter();
  const { user, refreshUser } = useSession();

  const [saved, setSaved] = useState({ name: user?.name ?? '', alias: user?.alias ?? '' });
  const [name, setName] = useState(saved.name);
  const [alias, setAlias] = useState(saved.alias);
  const [nameError, setNameError] = useState<string>();
  const [aliasError, setAliasError] = useState<string>();
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [newEmail, setNewEmail] = useState('');

  const [discarded, setDiscarded] = useState(false);
  const [leaveRepeat, setLeaveRepeat] = useState<(() => void) | null>(null);
  const [leaving, setLeaving] = useState<(() => void) | null>(null);

  const savedName = saved.name.trim();
  const savedAlias = saved.alias.trim();
  const changed = name.trim() !== savedName || alias.trim() !== savedAlias;
  const dirty = changed || newEmail !== '';

  usePreventRemove(dirty && !discarded, ({ repeat }) => setLeaveRepeat(() => repeat));

  // La salida se hace cuando la protección ya está apagada (después del siguiente render). Sin historial
  // (por ejemplo al recargar la página) repetir la acción bloqueada no funciona: se navega de nuevo.
  useEffect(() => {
    if (!discarded || !leaving) return;
    if (router.canGoBack()) leaving();
    else router.dismissTo('/profile');
  }, [discarded, leaving, router]);

  // Un nombre que ya estaba guardado no se vuelve a validar (puede venir de antes de las reglas actuales).
  function nameProblem(value: string) {
    return value.trim() === savedName ? undefined : validateName(value);
  }

  async function handleSave() {
    const nextNameError = nameProblem(name);
    const nextAliasError = validateAlias(alias);
    setNameError(nextNameError);
    setAliasError(nextAliasError);
    setNotice(null);
    if (nextNameError || nextAliasError) return;

    const trimmedName = name.trim();
    const trimmedAlias = alias.trim();
    const input: { name?: string; alias?: string | null } = {};
    if (trimmedName !== savedName) input.name = trimmedName;
    if (trimmedAlias !== savedAlias) input.alias = trimmedAlias === '' ? null : trimmedAlias;

    setSaving(true);
    try {
      await updateProfile(input);
      setSaved({ name: trimmedName, alias: trimmedAlias });
      setName(trimmedName);
      setAlias(trimmedAlias);
      setNotice({ kind: 'success', title: 'Cambios guardados' });
      // Si falla la lectura, el guardado igual salió bien: el perfil se actualiza en la próxima carga.
      await refreshUser().catch(() => {});
    } catch (error) {
      const message = accountErrorMessage(error, 'profile');
      if (error instanceof ApiError && error.status === 409) setAliasError(message);
      else setNotice({ kind: 'error', title: message });
    } finally {
      setSaving(false);
    }
  }

  return (
    <AccountScreen title="Editar perfil">
      {notice ? <Banner variant={notice.kind} icon={BANNER_ICONS[notice.kind]} title={notice.title} /> : null}

      <PhotoSection onNotice={setNotice} />

      <View style={styles.fields}>
        <TextField
          label="Nombre"
          required
          value={name}
          onChangeText={(value) => {
            setName(value);
            setNameError(undefined);
            setNotice(null);
          }}
          onBlur={() => setNameError(nameProblem(name))}
          error={nameError}
          maxLength={50}
          autoComplete="name"
          autoCapitalize="words"
          textContentType="name"
        />
        <TextField
          label="Alias"
          help="Entre 1 y 15 letras o números, sin espacios. Es opcional."
          value={alias}
          onChangeText={(value) => {
            setAlias(value);
            setAliasError(undefined);
            setNotice(null);
          }}
          onBlur={() => setAliasError(validateAlias(alias))}
          error={aliasError}
          maxLength={15}
          autoCapitalize="none"
          autoCorrect={false}
        />
        <Button
          label="Guardar cambios"
          loading={saving}
          loadingLabel="Guardando…"
          disabled={!changed}
          hint={changed ? undefined : 'Cambia tu nombre o tu alias para guardar.'}
          onPress={handleSave}
        />
      </View>

      <EmailChangeSection newEmail={newEmail} onNewEmailChange={setNewEmail} onNotice={setNotice} />

      <ConfirmDialog
        visible={leaveRepeat !== null}
        destructive
        icon={LogOut}
        title="¿Salir sin guardar?"
        message="Tienes cambios sin guardar. Si sales, se pierden."
        confirmLabel="Salir sin guardar"
        cancelLabel="Seguir editando"
        onConfirm={() => {
          const repeat = leaveRepeat;
          setLeaveRepeat(null);
          setDiscarded(true);
          setLeaving(repeat ? () => repeat : null);
        }}
        onCancel={() => setLeaveRepeat(null)}
      />
    </AccountScreen>
  );
}

const styles = StyleSheet.create({
  fields: { gap: Spacing.three },
});
