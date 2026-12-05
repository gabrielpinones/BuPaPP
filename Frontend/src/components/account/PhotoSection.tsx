import * as ImagePicker from 'expo-image-picker';
import { Camera, Trash2 } from 'lucide-react-native';
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Banner, BANNER_ICONS, Button, ConfirmDialog } from '@/components/ui';
import { Spacing, Type } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { deletePhoto, uploadPhoto } from '@/services/meService';
import { useSession } from '@/services/session';

import { Avatar } from './Avatar';
import { accountErrorMessage } from './errors';

const PHOTO_MAX_BYTES = 2 * 1024 * 1024;
const PHOTO_TYPES = ['image/jpeg', 'image/jpg', 'image/png'];

function photoIssue({ mimeType, fileSize }: Pick<ImagePicker.ImagePickerAsset, 'mimeType' | 'fileSize'>) {
  if (mimeType && !PHOTO_TYPES.includes(mimeType)) return 'Elige una foto JPG o PNG.';
  if (fileSize && fileSize > PHOTO_MAX_BYTES) return 'La foto pesa más de 2 MB. Elige otra más liviana.';
  return undefined;
}

export interface PhotoSectionProps {
  /** `null` al elegir otra foto; un aviso de éxito cuando la foto se sube o se quita. */
  onNotice: (notice: { kind: 'success'; title: string } | null) => void;
}

/** Foto de perfil: se elige, se valida y se sube en el acto, o se quita con confirmación. */
export function PhotoSection({ onNotice }: PhotoSectionProps) {
  const theme = useTheme();
  const { user, refreshUser } = useSession();
  const [photoBusy, setPhotoBusy] = useState<'upload' | 'remove' | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [photoError, setPhotoError] = useState<string>();
  const [removingPhoto, setRemovingPhoto] = useState(false);

  async function handlePickPhoto() {
    setPhotoError(undefined);
    onNotice(null);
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
    const issue = photoIssue(asset);
    if (issue) {
      setPhotoError(issue);
      return;
    }

    setPhotoBusy('upload');
    try {
      await uploadPhoto({ uri: asset.uri, mimeType: asset.mimeType, fileName: asset.fileName });
      await refreshUser();
      onNotice({ kind: 'success', title: 'Foto actualizada' });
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
      onNotice({ kind: 'success', title: 'Foto quitada' });
    } catch (error) {
      setRemovingPhoto(false);
      setPhotoError(accountErrorMessage(error, 'photo'));
    } finally {
      setPhotoBusy(null);
    }
  }

  return (
    <>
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
        {photoError ? <Banner variant="error" icon={BANNER_ICONS.error} title={photoError} /> : null}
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
    </>
  );
}

const styles = StyleSheet.create({
  photo: { alignItems: 'center', gap: Spacing.three },
  photoActions: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: Spacing.two },
  center: { textAlign: 'center' },
});
