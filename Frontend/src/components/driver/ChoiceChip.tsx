import { Pressable, StyleSheet, Text } from 'react-native';

import { Border, Radius, Spacing, Touch, Type } from '@/constants/theme';
import { useKeyboardFocusRing } from '@/hooks/use-keyboard-focus-ring';
import { useTheme } from '@/hooks/use-theme';
import { keyActivation } from '@/lib/a11y';

export interface ChoiceChipProps {
  label: string;
  selected: boolean;
  onPress: () => void;
}

/** Opción de un grupo de selección única. La elegida lleva fondo, borde grueso y texto en negrita. */
export function ChoiceChip({ label, selected, onPress }: ChoiceChipProps) {
  const theme = useTheme();
  const { handlers, ringStyle } = useKeyboardFocusRing();

  return (
    <Pressable
      role="radio"
      aria-checked={selected}
      accessibilityState={{ checked: selected, selected }}
      accessibilityLabel={label}
      onPress={onPress}
      {...keyActivation(onPress)}
      {...handlers}
      style={({ pressed }) => [
        styles.chip,
        {
          backgroundColor: selected ? theme.surface : theme.background,
          borderColor: theme.border,
          borderWidth: selected ? Border.focus : Border.thin,
        },
        pressed && styles.pressed,
        ringStyle,
      ]}
    >
      <Text style={[selected ? Type.bodyStrong : Type.body, { color: theme.text }]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  chip: {
    justifyContent: 'center',
    minHeight: Touch.min,
    paddingHorizontal: Spacing.three,
    borderRadius: Radius.md,
  },
  pressed: { transform: [{ scale: 0.98 }] },
});
