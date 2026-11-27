import { Check, Circle } from 'lucide-react-native';
import { StyleSheet, Text, View } from 'react-native';

import { Spacing, Type } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

// Mismas reglas que Backend/src/shared/password.js (C09).
const REQUIREMENTS = [
  { text: 'Entre 8 y 15 caracteres', ok: (pwd: string) => pwd.length >= 8 && pwd.length <= 15 },
  { text: 'Una letra minúscula', ok: (pwd: string) => /[a-z]/.test(pwd) },
  { text: 'Una letra mayúscula', ok: (pwd: string) => /[A-Z]/.test(pwd) },
  { text: 'Un número', ok: (pwd: string) => /\d/.test(pwd) },
  { text: 'Un símbolo, por ejemplo ! o #', ok: (pwd: string) => /[!-/:-@[-`{-~]/.test(pwd) },
  { text: 'Sin espacios', ok: (pwd: string) => !/\s/.test(pwd) },
  { text: 'Sin tildes ni ñ', ok: (pwd: string) => /^[!-~\s]*$/.test(pwd) },
];

export function isPasswordValid(password: string) {
  return REQUIREMENTS.every((requirement) => requirement.ok(password));
}

/** Lista de requisitos de la contraseña. Cada uno lleva ícono y texto, no solo color. */
export function PasswordRequirements({ password }: { password: string }) {
  const theme = useTheme();

  return (
    <View role="list" style={styles.list}>
      {REQUIREMENTS.map((requirement) => {
        const met = requirement.ok(password);
        const Icon = met ? Check : Circle;
        return (
          <View
            key={requirement.text}
            role="listitem"
            accessibilityLabel={`${requirement.text}: ${met ? 'cumplido' : 'falta'}`}
            style={styles.item}
          >
            <Icon size={18} color={theme.text} strokeWidth={met ? 3 : 2} aria-hidden />
            <Text style={[met ? Type.bodyStrong : Type.body, { color: theme.text }]}>{requirement.text}</Text>
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  list: { gap: Spacing.one },
  item: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
});
