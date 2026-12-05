import { Check, Moon, Sun, SunMoon, type LucideIcon } from 'lucide-react-native';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Border, Radius, Spacing, Touch, Type } from '@/constants/theme';
import { useKeyboardFocusRing } from '@/hooks/use-keyboard-focus-ring';
import { useTheme } from '@/hooks/use-theme';
import type { ThemePreference } from '@/services/meService';

import { keyActivation } from '@/lib/a11y';

interface ThemeOptionData {
  value: ThemePreference;
  title: string;
  description: string;
  icon: LucideIcon;
}

const OPTIONS: ThemeOptionData[] = [
  { value: 'LIGHT', title: 'Clara', description: 'Siempre con fondo claro.', icon: Sun },
  { value: 'DARK', title: 'Oscura', description: 'Siempre con fondo oscuro.', icon: Moon },
  { value: 'AUTO', title: 'Automática', description: 'Sigue el tema de tu teléfono.', icon: SunMoon },
];

export interface ThemeChoiceProps {
  value: ThemePreference;
  onChange: (value: ThemePreference) => void;
  /** Ignora los toques sin cambiar el aspecto (por ejemplo mientras se guarda). */
  disabled?: boolean;
}

/**
 * Selector de tema con tres opciones visibles a la vez. La elegida lleva fondo, borde grueso y una
 * marca de verificación: nunca depende solo del color.
 */
export function ThemeChoice({ value, onChange, disabled = false }: ThemeChoiceProps) {
  return (
    <View role="radiogroup" accessibilityLabel="Tema de la app" style={styles.group}>
      {OPTIONS.map((option) => (
        <ThemeOption
          key={option.value}
          option={option}
          selected={option.value === value}
          disabled={disabled}
          onPress={() => {
            if (!disabled && option.value !== value) onChange(option.value);
          }}
        />
      ))}
    </View>
  );
}

function ThemeOption({
  option,
  selected,
  disabled,
  onPress,
}: {
  option: ThemeOptionData;
  selected: boolean;
  disabled: boolean;
  onPress: () => void;
}) {
  const theme = useTheme();
  const { handlers, ringStyle } = useKeyboardFocusRing();
  const { title, description, icon: Icon } = option;

  return (
    <Pressable
      role="radio"
      aria-checked={selected}
      accessibilityLabel={`${title}. ${description}`}
      accessibilityState={{ checked: selected, selected, disabled }}
      onPress={onPress}
      {...keyActivation(onPress)}
      {...handlers}
      style={[
        styles.option,
        {
          backgroundColor: selected ? theme.surface : theme.background,
          borderColor: theme.border,
          borderWidth: selected ? Border.focus : Border.thin,
        },
        ringStyle,
      ]}
    >
      <Icon size={24} color={theme.text} strokeWidth={2} aria-hidden />
      <View style={styles.texts}>
        <Text style={[Type.bodyStrong, { color: theme.text }]}>{title}</Text>
        <Text style={[Type.body, { color: theme.textSecondary }]}>{description}</Text>
      </View>
      {selected ? <Check size={24} color={theme.text} strokeWidth={3} aria-hidden /> : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  group: { gap: Spacing.two },
  option: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
    minHeight: Touch.min + Spacing.three,
    paddingVertical: Spacing.two + Spacing.one,
    paddingHorizontal: Spacing.three,
    borderRadius: Radius.md,
  },
  texts: { flex: 1, gap: Spacing.half },
});
