import { Star } from 'lucide-react-native';
import { Pressable, StyleSheet, View } from 'react-native';

import { Border, Radius, Touch } from '@/constants/theme';
import { useKeyboardFocusRing } from '@/hooks/use-keyboard-focus-ring';
import { useTheme } from '@/hooks/use-theme';

export interface FavoriteButtonProps {
  active: boolean;
  /** Nombre de lo que se guarda: «la línea 101», «el paradero Terminal de Buses». */
  subject: string;
  busy?: boolean;
  onPress: () => void;
}

/** Estrella de favorito: llena y con marco cuando está guardado, vacía si no. */
export function FavoriteButton({ active, subject, busy = false, onPress }: FavoriteButtonProps) {
  const theme = useTheme();
  const { handlers, ringStyle } = useKeyboardFocusRing();

  return (
    <Pressable
      role="button"
      aria-pressed={active}
      accessibilityState={{ selected: active, busy }}
      accessibilityLabel={active ? `Quitar ${subject} de favoritos` : `Guardar ${subject} en favoritos`}
      disabled={busy}
      onPress={onPress}
      hitSlop={4}
      {...handlers}
      style={({ pressed }) => [
        styles.button,
        {
          borderColor: theme.border,
          backgroundColor: active ? theme.surface : theme.background,
        },
        pressed && styles.pressed,
        ringStyle,
      ]}
    >
      <View>
        <Star
          size={26}
          color={theme.text}
          fill={active ? theme.text : 'none'}
          strokeWidth={2}
          aria-hidden
        />
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: {
    width: Touch.min,
    height: Touch.min,
    borderRadius: Radius.pill,
    borderWidth: Border.thin,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pressed: { transform: [{ scale: 0.95 }] },
});
