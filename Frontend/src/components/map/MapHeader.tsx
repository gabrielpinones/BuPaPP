import { User } from 'lucide-react-native';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Palette, Radius, Spacing, Type } from '@/constants/theme';
import { useKeyboardFocusRing } from '@/hooks/use-keyboard-focus-ring';
import { useTheme } from '@/hooks/use-theme';

export interface MapHeaderProps {
  isGuest: boolean;
  onOpenProfile: () => void;
}

/** Cabecera flotante del mapa principal: marca, tipo de sesión y acceso al perfil. */
export function MapHeader({ isGuest, onOpenProfile }: MapHeaderProps) {
  const theme = useTheme();
  const { handlers, ringStyle } = useKeyboardFocusRing();

  return (
    <View
      style={[
        styles.header,
        { backgroundColor: theme.surface, borderColor: theme.border, shadowColor: Palette.ink },
      ]}
    >
      <View>
        <Text style={[styles.brand, { color: theme.text }]}>VoyBus</Text>
        <Text style={[styles.subtitle, { color: theme.textSecondary }]}>Transporte en Antofagasta</Text>
      </View>

      <View style={styles.actions}>
        <View style={[styles.statusBadge, { backgroundColor: theme.background, borderColor: theme.border }]}>
          <Text style={[styles.statusText, { color: theme.text }]}>{isGuest ? 'Invitado' : 'Usuario'}</Text>
        </View>

        <Pressable
          style={[
            styles.profileButton,
            { backgroundColor: theme.background, borderColor: theme.border },
            ringStyle,
          ]}
          onPress={onOpenProfile}
          accessibilityRole="button"
          accessibilityLabel="Abrir mi perfil"
          {...handlers}
        >
          <User size={20} color={theme.text} strokeWidth={2} aria-hidden />
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  header: {
    position: 'absolute',
    top: 12,
    left: Spacing.three,
    right: Spacing.three,
    zIndex: 1000,
    borderRadius: Radius.lg,
    borderWidth: 1,
    padding: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    elevation: 5,
    shadowOpacity: 0.12,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 3 },
  },
  brand: {
    fontSize: 21,
    fontWeight: 'bold',
  },
  subtitle: {
    fontSize: Type.caption.fontSize,
    marginTop: 3,
  },
  actions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
  },
  statusBadge: {
    borderWidth: 1,
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: 18,
  },
  statusText: {
    fontSize: Type.caption.fontSize,
    fontWeight: '600',
  },
  profileButton: {
    width: 48,
    height: 48,
    borderRadius: 24,
    borderWidth: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
});
