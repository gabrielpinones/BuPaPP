import type { ReactNode } from 'react';
import { Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import { Border, Elevation, Radius } from '@/constants/theme';
import { useKeyboardFocusRing } from '@/hooks/use-keyboard-focus-ring';
import { useTheme } from '@/hooks/use-theme';

export interface CardProps {
  children: ReactNode;
  /** Agrega sombra (de ink). Por defecto es plana. */
  raised?: boolean;
  /** Si existe, toda la tarjeta es un botón. */
  onPress?: () => void;
  accessibilityLabel?: string;
  style?: StyleProp<ViewStyle>;
}

/** Superficie secundaria: mist con borde en claro, ink con borde mist en oscuro. */
export function Card({ children, raised = false, onPress, accessibilityLabel, style }: CardProps) {
  const theme = useTheme();
  const { handlers, ringStyle } = useKeyboardFocusRing();
  const surfaceStyle = [
    styles.card,
    { backgroundColor: theme.surface, borderColor: theme.border },
    raised && Elevation.card,
  ];

  if (!onPress) {
    return <View style={[surfaceStyle, style]}>{children}</View>;
  }

  return (
    <Pressable
      role="button"
      accessibilityLabel={accessibilityLabel}
      onPress={onPress}
      {...handlers}
      style={({ pressed }) => [surfaceStyle, pressed && styles.pressed, style, ringStyle]}
    >
      {children}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    borderWidth: Border.thin,
    borderRadius: Radius.lg,
    padding: 16,
    gap: 8,
  },
  pressed: { transform: [{ scale: 0.98 }] },
});
