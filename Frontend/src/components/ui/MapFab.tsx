import { ScanLine, type LucideIcon } from 'lucide-react-native';
import { Pressable, StyleSheet, Text, type StyleProp, type ViewStyle } from 'react-native';

import { Border, Elevation, Radius, Touch, Type } from '@/constants/theme';
import { useKeyboardFocusRing } from '@/hooks/use-keyboard-focus-ring';
import { useTheme } from '@/hooks/use-theme';

export interface MapFabProps {
  onPress: () => void;
  label?: string;
  icon?: LucideIcon;
  disabled?: boolean;
  /** El padre lo posiciona (position absolute, bottom/right y área segura). */
  style?: StyleProp<ViewStyle>;
}

/**
 * Botón flotante «Subir al bus». Píldora sólida con los colores del botón principal
 * (11,94:1 en los dos temas), de 56 dp como mínimo, con sombra.
 */
export function MapFab({ onPress, label = 'Subir al bus', icon: Icon = ScanLine, disabled = false, style }: MapFabProps) {
  const theme = useTheme();
  const { handlers, ringStyle } = useKeyboardFocusRing();
  const background = disabled ? theme.surface : theme.primary;
  const foreground = disabled ? theme.text : theme.onPrimary;

  return (
    <Pressable
      role="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      {...handlers}
      style={({ pressed }) => [
        styles.base,
        !disabled && Elevation.fab,
        {
          backgroundColor: background,
          borderColor: theme.border,
          borderWidth: disabled ? Border.thin : 0,
          borderStyle: disabled ? 'dashed' : 'solid',
        },
        pressed && styles.pressed,
        style,
        ringStyle,
      ]}
    >
      <Icon size={24} color={foreground} strokeWidth={2} aria-hidden />
      <Text maxFontSizeMultiplier={1.5} style={[Type.bodyStrong, styles.label, { color: foreground }]}>
        {label}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    alignSelf: 'flex-start',
    gap: 12,
    minHeight: Touch.fab,
    paddingHorizontal: 24,
    paddingVertical: 12,
    borderRadius: Radius.pill,
  },
  pressed: { transform: [{ scale: 0.97 }] },
  label: { fontSize: 17, fontWeight: '700' },
});
