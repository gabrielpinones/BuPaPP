import * as ImagePicker from 'expo-image-picker';
import { usePreventRemove, useRouter } from 'expo-router';
import { Camera, CircleAlert, CircleCheck, LogOut, Mail, Trash2 } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { accountErrorMessage, AccountScreen, Avatar, SectionTitle } from '@/components/account';
import { Banner, Button, CodeField, ConfirmDialog, TextField } from '@/components/ui';
import { Spacing, Type } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { ApiError } from '@/services/api';
import {
  deletePhoto,
  requestEmailChange,
  updateProfile,
  uploadPhoto,
  verifyEmailChange,
} from '@/services/meService';
import { useSession } from '@/services/session';

const PHOTO_MAX_BYTES = 2 * 1024 * 1024;
const RESEND_SECONDS = 60;
const NAME_RE = /^[\p{L}][\p{L} '-]*$/u;
const ALIAS_RE = /^[A-Za-z0-9]{1,15}$/;
const EMAIL_RE = /^\S+@\S+\.\S+$/;

type Notice = { kind: 'success' | 'error'; title: string };
type EmailStep = 'idle' | 'form' | 'code';

function validateName(value: string) {
  const name = value.trim();
  if (name.length < 2 || name.length > 50) return 'El nombre debe tener entre 2 y 50 caracteres.';
  if (!NAME_RE.test(name)) return 'El nombre solo puede tener letras, espacios, apóstrofos y guiones.';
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
  const theme = useTheme();
  const router = useRouter();
  const { user, refreshUser } = useSession();

  const [saved, setSaved] = useState({ name: user?.name ?? '', alias: user?.alias ?? '' });
  const [name, setName] = useState(saved.name);
  const [alias, setAlias] = useState(saved.alias);
  const [nameError, setNameError] = useState<string>();
  const [aliasError, setAliasError] = useState<string>();
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<Notice | null>(null);

  const [photoBusy, setPhotoBusy] = useState<'upload' | 'remove' | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [photoError, setPhotoError] = useState<string>();
  const [removingPhoto, setRemovingPhoto] = useState(false);

  const [emailStep, setEmailStep] = useState<EmailStep>('idle');
  const [newEmail, setNewEmail] = useState('');
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [emailBusy, setEmailBusy] = useState(false);
  const [emailFieldError, setEmailFieldError] = useState<string>();
  const [passwordError, setPasswordError] = useState<string>();
  const [codeError, setCodeError] = useState<string>();
  const [emailBanner, setEmailBanner] = useState<string>();
  const [cooldown, setCooldown] = useState(0);

  const [discarded, setDiscarded] = useState(false);
  const [leaveRepeat, setLeaveRepeat] = useState<(() => void) | null>(null);
  const [leaving, setLeaving] = useState<(() => void) | null>(null);

  const savedName = saved.name.trim();
  const savedAlias = saved.alias.trim();
  const changed = name.trim() !== savedName || alias.trim() !== savedAlias;
  const dirty = changed || newEmail !== '';
  const usesGoogle = user?.authProvider === 'GOOGLE';

  usePreventRemove(dirty && !discarded, ({ repeat }) => setLeaveRepeat(() => repeat));

  // La salida se hace cuando la protección ya está apagada (después del siguiente render). Sin historial
  // (por ejemplo al recargar la página) repetir la acción bloqueada no funciona: se navega de nuevo.
  useEffect(() => {
    if (!discarded || !leaving) return;
    if (router.canGoBack()) leaving();
    else router.dismissTo('/profile');
  }, [discarded, leaving, router]);

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = setTimeout(() => setCooldown((seconds) => seconds - 1), 1000);
    return () => clearTimeout(timer);
  }, [cooldown]);

  // Un nombre que ya estaba guardado no se vuelve a validar (puede venir de antes de las reglas actuales).
  function nameProblem(value: string) {
    return value.trim() === savedName ? undefined : validateName(value);
  }

  function resetEmailFlow() {
    setEmailStep('idle');
    setNewEmail('');
    setPassword('');
    setCode('');
    setEmailFieldError(undefined);
    setPasswordError(undefined);
    setCodeError(undefined);
    setEmailBanner(undefined);
    setCooldown(0);
  }

  async function handlePickPhoto() {
    setPhotoError(undefined);
    setNotice(null);
    let result: ImagePicker.ImagePickerResult;
    setPickerOpen(true);
    try {
      result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        allowsEditing: true,
        aspect: [1, 1],
        quality: 0.8,
      });
    } catch {
      setPhotoError('No se pudo abrir la foto. Elige otra imagen JPG o PNG, o revisa el permiso de fotos de la app.');
      return;
    } finally {
      setPickerOpen(false);
    }
    if (result.canceled || result.assets.length === 0) return;

    const asset = result.assets[0];
    if (asset.mimeType && !['image/jpeg', 'image/jpg', 'image/png'].includes(asset.mimeType)) {
      setPhotoError('Elige una foto JPG o PNG.');
      return;
    }
    if (asset.fileSize && asset.fileSize > PHOTO_MAX_BYTES) {
      setPhotoError('La foto pesa más de 2 MB. Elige otra más liviana.');
      return;
    }

    setPhotoBusy('upload');
    try {
      await uploadPhoto({ uri: asset.uri, mimeType: asset.mimeType, fileName: asset.fileName });
      await refreshUser();
      setNotice({ kind: 'success', title: 'Foto actualizada' });
    } catch (error) {
      setPhotoError(accountErrorMessage(error, 'photo'));
    } finally {
      setPhotoBusy(null);
    }
  }

  async function handleRemovePhoto() {
    setPhotoBusy('remove');
    setPhotoError(undefined);
    try {
      await deletePhoto();
      await refreshUser();
      setRemovingPhoto(false);
      setNotice({ kind: 'success', title: 'Foto quitada' });
    } catch (error) {
      setRemovingPhoto(false);
      setPhotoError(accountErrorMessage(error, 'photo'));
    } finally {
      setPhotoBusy(null);
    }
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

  async function handleRequestCode(resend = false) {
    const email = newEmail.trim().toLowerCase();
    setEmailBanner(undefined);
    if (!resend) {
      const emailProblem = !EMAIL_RE.test(email)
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
      setCooldown(RESEND_SECONDS);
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
    if (!/^\d{6}$/.test(value)) {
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
      setNotice({ kind: 'success', title: `Tu correo ahora es ${confirmedEmail}` });
    } catch (error) {
      const message = accountErrorMessage(error, 'emailVerify');
      if (error instanceof ApiError && error.status === 401) setCodeError(message);
      else setEmailBanner(message);
    } finally {
      setEmailBusy(false);
    }
  }

  const resendHint = cooldown > 0 ? `Podrás pedir otro código en ${cooldown} s.` : undefined;

  return (
    <AccountScreen title="Editar perfil">
      {notice ? (
        <Banner
          variant={notice.kind}
          icon={notice.kind === 'success' ? CircleCheck : CircleAlert}
          title={notice.title}
        />
      ) : null}

      <View style={styles.photo}>
        <Avatar name={user?.name} photoUrl={user?.photoUrl} size={96} />
        <View style={styles.photoActions}>
          <Button
            label="Elegir foto"
            icon={Camera}
            variant="secondary"
            fullWidth={false}
            loading={photoBusy === 'upload'}
            loadingLabel="Subiendo…"
            disabled={photoBusy === 'remove' || pickerOpen}
            onPress={handlePickPhoto}
          />
          {user?.photoUrl ? (
            <Button
              label="Quitar foto"
              icon={Trash2}
              variant="text"
              fullWidth={false}
              disabled={photoBusy !== null}
              onPress={() => setRemovingPhoto(true)}
            />
          ) : null}
        </View>
        <Text style={[Type.caption, styles.center, { color: theme.textSecondary }]}>
          La foto se guarda al elegirla. Usa una imagen JPG o PNG de hasta 2 MB.
        </Text>
        {photoError ? <Banner variant="error" icon={CircleAlert} title={photoError} /> : null}
      </View>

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
            />
            {emailBanner ? <Banner variant="error" icon={CircleAlert} title={emailBanner} /> : null}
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
            {emailBanner ? <Banner variant="error" icon={CircleAlert} title={emailBanner} /> : null}
            <Button
              label="Confirmar correo"
              loading={emailBusy}
              loadingLabel="Confirmando…"
              onPress={() => handleVerifyCode(code)}
            />
            <Button
              label="Reenviar código"
              variant="secondary"
              disabled={cooldown > 0 || emailBusy}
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

      <ConfirmDialog
        visible={removingPhoto}
        destructive
        icon={Trash2}
        title="¿Quitar tu foto?"
        message="Volverás a ver tus iniciales."
        confirmLabel="Quitar foto"
        loading={photoBusy === 'remove'}
        onConfirm={handleRemovePhoto}
        onCancel={() => setRemovingPhoto(false)}
      />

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
  photo: { alignItems: 'center', gap: Spacing.three },
  photoActions: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: Spacing.two },
  center: { textAlign: 'center' },
  fields: { gap: Spacing.three },
});
