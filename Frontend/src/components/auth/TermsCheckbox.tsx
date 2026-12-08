import { Check, CircleAlert } from 'lucide-react-native';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Banner } from '@/components/ui';
import { Border, Radius, Spacing, Touch, Type } from '@/constants/theme';
import { useKeyboardFocusRing } from '@/hooks/use-keyboard-focus-ring';
import { useTheme } from '@/hooks/use-theme';

const LABEL = 'Acepto los términos de privacidad';

interface TermsCheckboxProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  onBlur?: () => void;
  error?: string;
  disabled?: boolean;
}

/** Casilla de términos. La marca (ícono) se ve además del relleno; en web se opera con Espacio y Enter. */
export function TermsCheckbox({ checked, onChange, onBlur, error, disabled = false }: TermsCheckboxProps) {
  const theme = useTheme();
  const { handlers, ringStyle } = useKeyboardFocusRing();

  return (
    <View style={styles.wrapper}>
      <Pressable
        role="checkbox"
        aria-checked={checked}
        accessibilityLabel={LABEL}
        accessibilityState={{ checked, disabled }}
        disabled={disabled}
        onPress={() => onChange(!checked)}
        // En web, react-native-web solo activa con Enter; la casilla también se marca con Espacio.
        onKeyDown={(event) => {
          if (event.nativeEvent.key === ' ') {
            event.preventDefault();
            if (!disabled) onChange(!checked);
          }
        }}
        onFocus={handlers.onFocus}
        onBlur={(event) => {
          handlers.onBlur(event);
          onBlur?.();
        }}
        style={({ pressed }) => [styles.row, pressed && styles.pressed, ringStyle]}
      >
        <View
          aria-hidden
          style={[
            styles.box,
            {
              backgroundColor: checked ? theme.primary : theme.background,
              borderColor: theme.border,
              borderWidth: error ? Border.focus : Border.strong,
            },
          ]}
        >
          {checked ? <Check size={20} color={theme.onPrimary} strokeWidth={3} aria-hidden /> : null}
        </View>
        <Text style={[Type.body, styles.label, { color: theme.text }]}>{LABEL}</Text>
      </Pressable>
      {error ? <Banner variant="error" icon={CircleAlert} title={error} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: { alignSelf: 'stretch', gap: 6 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
    minHeight: Touch.min,
    paddingVertical: Spacing.one,
  },
  pressed: { transform: [{ scale: 0.99 }] },
  box: {
    width: 28,
    height: 28,
    borderRadius: Radius.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  label: { flex: 1 },
});
