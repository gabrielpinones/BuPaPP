import { TextField, type TextFieldProps } from '@/components/ui';

export type ReauthPasswordFieldProps = Pick<TextFieldProps, 'value' | 'onChangeText' | 'error' | 'autoFocus'>;

/** Contraseña actual que se pide para confirmar un cambio sensible de la cuenta. */
export function ReauthPasswordField(props: ReauthPasswordFieldProps) {
  return (
    <TextField
      label="Tu contraseña"
      help="La pedimos para confirmar que eres tú."
      secureTextEntry
      autoCapitalize="none"
      autoComplete="current-password"
      textContentType="password"
      {...props}
    />
  );
}
