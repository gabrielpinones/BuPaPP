import { Check } from 'lucide-react-native';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Border, Radius, Spacing, Touch, Type } from '@/constants/theme';
import { useKeyboardFocusRing } from '@/hooks/use-keyboard-focus-ring';
import { useTheme } from '@/hooks/use-theme';

import { keyActivation } from '@/lib/a11y';

export interface SwitchProps {
  /** Nombre del interruptor: también es su nombre accesible. */
  title: string;
  description?: string;
  value: boolean;
  onValueChange: (value: boolean) => void;
  /** Ignora los toques sin cambiar el aspecto (por ejemplo mientras se guarda). */
  disabled?: boolean;
}

/**
 * Interruptor de paleta propia. Dice su estado de tres formas: posición de la perilla, marca de
 * verificación y el texto «Activado» o «Desactivado». Toda la fila es el control (alto mínimo 48).
 */
export function Switch({ title, description, value, onValueChange, disabled = false }: SwitchProps) {
  const theme = useTheme();
  const { handlers, ringStyle } = useKeyboardFocusRing();
  const toggle = () => {
    if (!disabled) onValueChange(!value);
  };

  return (
    <Pressable
      role="switch"
      aria-checked={value}
      accessibilityLabel={title}
      accessibilityHint={description}
      accessibilityState={{ checked: value, disabled }}
      onPress={toggle}
      {...keyActivation(toggle)}
      {...handlers}
      style={[styles.row, { borderBottomColor: theme.border }, ringStyle]}
    >
      <View style={styles.texts}>
        <Text style={[Type.bodyStrong, { color: theme.text }]}>{title}</Text>
        {description ? <Text style={[Type.body, { color: theme.textSecondary }]}>{description}</Text> : null}
      </View>
      <View style={styles.control}>
        <View
          style={[
            styles.track,
            {
              backgroundColor: value ? theme.primary : theme.background,
              borderColor: theme.border,
              justifyContent: value ? 'flex-end' : 'flex-start',
            },
          ]}
        >
          <View
            style={[
              styles.thumb,
              { backgroundColor: value ? theme.onPrimary : theme.primary, borderColor: theme.border },
            ]}
          >
            {value ? <Check size={14} color={theme.primary} strokeWidth={3} aria-hidden /> : null}
          </View>
        </View>
        <Text style={[Type.caption, { color: theme.textSecondary }]}>{value ? 'Activado' : 'Desactivado'}</Text>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
    minHeight: Touch.min + Spacing.three,
    paddingVertical: Spacing.two + Spacing.one,
    borderBottomWidth: Border.thin,
  },
  texts: { flex: 1, gap: Spacing.half },
  control: { alignItems: 'center', gap: Spacing.one, minWidth: 72 },
  track: {
    width: 52,
    height: 32,
    borderRadius: Radius.pill,
    borderWidth: Border.strong,
    padding: 3,
    flexDirection: 'row',
    alignItems: 'center',
  },
  thumb: {
    width: 22,
    height: 22,
    borderRadius: Radius.pill,
    borderWidth: Border.thin,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
