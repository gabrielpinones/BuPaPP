import { PASSWORD_RULES } from '@/lib/forms/validation';

/** Props de TextInput para escribir una contraseña nueva. */
export function newPasswordProps(showPassword: boolean, busy: boolean) {
  return {
    secureTextEntry: !showPassword,
    autoCapitalize: 'none',
    autoComplete: 'new-password',
    textContentType: 'newPassword',
    passwordRules: PASSWORD_RULES,
    autoCorrect: false,
    spellCheck: false,
    editable: !busy,
  } as const;
}
