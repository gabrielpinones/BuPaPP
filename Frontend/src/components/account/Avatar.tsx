import { User } from 'lucide-react-native';
import { useState } from 'react';
import { Image, StyleSheet, Text, View } from 'react-native';

import { Border, Radius } from '@/constants/theme';
import { useAuthImage } from '@/hooks/use-auth-image';
import { useTheme } from '@/hooks/use-theme';

export interface AvatarProps {
  name?: string | null;
  photoUrl?: string | null;
  /** Diámetro en dp. */
  size?: number;
  /** Invitado: muestra un ícono en vez de iniciales. */
  guest?: boolean;
}

function initialsOf(name: string | null | undefined) {
  const words = (name ?? '').trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return '';
  const first = words[0][0];
  const second = words.length > 1 ? words[words.length - 1][0] : '';
  return `${first}${second}`.toUpperCase();
}

/** Foto de perfil, o las iniciales en un círculo si no hay foto o no carga. */
export function Avatar({ name, photoUrl, size = 64, guest = false }: AvatarProps) {
  const theme = useTheme();
  const source = useAuthImage(guest ? null : photoUrl);
  const [failedUri, setFailedUri] = useState<string | null>(null);
  const photo = source !== null && source.uri !== failedUri ? source : null;
  const initials = initialsOf(name);

  return (
    <View
      style={[
        styles.circle,
        { width: size, height: size, backgroundColor: theme.primary, borderColor: theme.border },
      ]}
    >
      {photo ? (
        <Image
          source={photo}
          style={{ width: size, height: size }}
          resizeMode="cover"
          onError={() => setFailedUri(photo.uri ?? null)}
          accessibilityLabel={`Foto de perfil de ${name ?? 'tu cuenta'}`}
        />
      ) : initials && !guest ? (
        <Text
          aria-hidden
          allowFontScaling={false}
          style={[styles.initials, { color: theme.onPrimary, fontSize: size * 0.38 }]}
        >
          {initials}
        </Text>
      ) : (
        <User size={size * 0.5} color={theme.onPrimary} strokeWidth={2} aria-hidden />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  circle: {
    borderRadius: Radius.pill,
    borderWidth: Border.thin,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  initials: { fontWeight: '700' },
});
