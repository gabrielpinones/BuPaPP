import { CircleAlert } from 'lucide-react-native';
import { useId, useState } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';

import { Border, Radius, Touch, Type } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

import { Banner } from './Banner';

const CODE_LENGTH = 6;

export interface CodeFieldProps {
  label: string;
  value: string;
  onChangeText: (value: string) => void;
  /** Se llama al completar los 6 dígitos. */
  onComplete?: (code: string) => void;
  help?: string;
  error?: string;
  disabled?: boolean;
  autoFocus?: boolean;
}

/**
 * Código de 6 dígitos. Es un solo TextInput (con el texto invisible) sobre seis casillas dibujadas:
 * así el autocompletar del SMS y el pegado funcionan como en un campo normal.
 */
export function CodeField({
  label,
  value,
  onChangeText,
  onComplete,
  help,
  error,
  disabled = false,
  autoFocus = false,
}: CodeFieldProps) {
  const theme = useTheme();
  const id = useId();
  const [focused, setFocused] = useState(false);
  const labelId = `${id}-label`;
  const activeIndex = Math.min(value.length, CODE_LENGTH - 1);

  function handleChange(text: string) {
    const digits = text.replace(/\D/g, '').slice(0, CODE_LENGTH);
    onChangeText(digits);
    if (digits.length === CODE_LENGTH) onComplete?.(digits);
  }

  return (
    <View style={styles.wrapper}>
      <Text nativeID={labelId} style={[Type.bodyStrong, { color: theme.text }]}>
        {label}
      </Text>
      {help ? <Text style={[Type.caption, { color: theme.textSecondary }]}>{help}</Text> : null}
      <View style={styles.boxesWrap}>
        <View style={styles.boxes} aria-hidden importantForAccessibility="no-hide-descendants">
          {Array.from({ length: CODE_LENGTH }, (_, index) => {
            const isActive = focused && index === activeIndex && !disabled;
            return (
              <View
                key={index}
                style={[
                  styles.box,
                  {
                    backgroundColor: disabled ? theme.surface : theme.background,
                    borderColor: theme.border,
                    borderWidth: error || isActive ? Border.focus : Border.strong,
                    borderStyle: disabled ? 'dashed' : 'solid',
                  },
                ]}
              >
                <Text style={[Type.display, { color: theme.text }]}>{value[index] ?? ''}</Text>
              </View>
            );
          })}
        </View>
        <TextInput
          value={value}
          onChangeText={handleChange}
          editable={!disabled}
          autoFocus={autoFocus}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          maxLength={CODE_LENGTH}
          inputMode="numeric"
          keyboardType="number-pad"
          textContentType="oneTimeCode"
          autoComplete="sms-otp"
          autoCorrect={false}
          caretHidden
          selectionColor="transparent"
          aria-labelledby={labelId}
          accessibilityLabel={label}
          accessibilityHint={help}
          aria-invalid={error ? true : undefined}
          style={styles.input}
        />
      </View>
      {error ? <Banner variant="error" icon={CircleAlert} title={error} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: { alignSelf: 'stretch', gap: 6 },
  boxesWrap: { alignSelf: 'stretch' },
  boxes: { flexDirection: 'row', gap: 8, justifyContent: 'center' },
  box: {
    flex: 1,
    maxWidth: 56,
    minHeight: Touch.field,
    borderRadius: Radius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  // El texto es transparente: solo sirve para recibir el foco, el teclado y el autocompletar.
  input: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    color: 'transparent',
    backgroundColor: 'transparent',
    fontSize: 28,
  },
});
