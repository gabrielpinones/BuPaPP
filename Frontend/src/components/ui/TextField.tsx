import { CircleAlert } from 'lucide-react-native';
import { useId, useState } from 'react';
import { StyleSheet, Text, TextInput, View, type TextInputProps } from 'react-native';

import { Border, Radius, Touch, Type } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

import { Banner } from './Banner';

export interface TextFieldProps extends Omit<TextInputProps, 'style' | 'placeholderTextColor'> {
  /** Etiqueta visible siempre. El placeholder nunca sustituye a la etiqueta. */
  label: string;
  /** Ayuda bajo la etiqueta; se lee como descripción del campo. */
  help?: string;
  /** Mensaje de error. Si existe, el campo queda inválido y el mensaje se anuncia. */
  error?: string;
  required?: boolean;
}

export function TextField({
  label,
  help,
  error,
  required = false,
  editable = true,
  onFocus,
  onBlur,
  ...inputProps
}: TextFieldProps) {
  const theme = useTheme();
  const id = useId();
  const [focused, setFocused] = useState(false);
  const labelId = `${id}-label`;

  // En oscuro el rojo no contrasta con ink: el campo engrosa el borde y el error va en un Banner.
  const borderWidth = error || focused ? Border.focus : Border.strong;

  return (
    <View style={styles.wrapper}>
      <Text nativeID={labelId} style={[Type.bodyStrong, { color: theme.text }]}>
        {label}
        {required ? <Text style={Type.body}> (obligatorio)</Text> : null}
      </Text>
      {help ? <Text style={[Type.caption, { color: theme.textSecondary }]}>{help}</Text> : null}
      <TextInput
        {...inputProps}
        editable={editable}
        aria-labelledby={labelId}
        accessibilityLabel={label}
        accessibilityHint={help}
        aria-invalid={error ? true : undefined}
        aria-required={required}
        placeholderTextColor={theme.textSecondary}
        onFocus={(event) => {
          setFocused(true);
          onFocus?.(event);
        }}
        onBlur={(event) => {
          setFocused(false);
          onBlur?.(event);
        }}
        style={[
          Type.body,
          styles.input,
          {
            color: theme.text,
            backgroundColor: editable ? theme.background : theme.surface,
            borderColor: theme.border,
            borderWidth,
            borderStyle: editable ? 'solid' : 'dashed',
          },
        ]}
      />
      {error ? <Banner variant="error" icon={CircleAlert} title={error} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: { alignSelf: 'stretch', gap: 6 },
  input: {
    minHeight: Touch.field,
    borderRadius: Radius.md,
    paddingHorizontal: 16,
    paddingVertical: 12,
    fontSize: 18,
  },
});
