import { Check } from 'lucide-react-native';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Border, Radius, Spacing, Touch, Type } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

export type Method = 'email' | 'phone';

const OPTIONS: { id: Method; label: string }[] = [
  { id: 'email', label: 'Correo' },
  { id: 'phone', label: 'Teléfono' },
];

interface MethodSwitchProps {
  label: string;
  value: Method;
  onChange: (method: Method) => void;
  disabled?: boolean;
}

/** Selector de dos opciones. La opción activa lleva ícono además del relleno, para no depender del color. */
export function MethodSwitch({ label, value, onChange, disabled = false }: MethodSwitchProps) {
  const theme = useTheme();

  return (
    <View role="tablist" accessibilityLabel={label} style={styles.row}>
      {OPTIONS.map((option) => {
        const selected = option.id === value;
        const foreground = selected ? theme.onPrimary : theme.text;
        return (
          <Pressable
            key={option.id}
            role="tab"
            aria-selected={selected}
            accessibilityState={{ selected, disabled }}
            disabled={disabled}
            onPress={() => {
              if (!selected) onChange(option.id);
            }}
            style={({ pressed }) => [
              styles.segment,
              {
                backgroundColor: selected ? theme.primary : theme.surface,
                borderColor: selected ? theme.primary : theme.border,
              },
              pressed && styles.pressed,
            ]}
          >
            {selected ? <Check size={20} color={foreground} strokeWidth={2.5} aria-hidden /> : null}
            <Text style={[Type.bodyStrong, { color: foreground }]}>{option.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: Spacing.two, alignSelf: 'stretch' },
  segment: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.two,
    minHeight: Touch.min + 4,
    paddingHorizontal: Spacing.three,
    paddingVertical: 10,
    borderRadius: Radius.pill,
    borderWidth: Border.thin,
  },
  pressed: { transform: [{ scale: 0.98 }] },
});
