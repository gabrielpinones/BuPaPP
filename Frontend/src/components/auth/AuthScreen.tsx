import type { ReactNode } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ScreenHeader } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

const FORM_MAX_WIDTH = 480;

/** Los botones de texto alineados a la izquierda compensan su relleno para quedar a ras de los campos. */
export const TEXT_BUTTON_OFFSET = { marginLeft: -Spacing.four } as const;

interface AuthScreenProps {
  /** Con título lleva encabezado (y volver si hay `onBack`); sin título es una portada. */
  title?: string;
  onBack?: () => void;
  children: ReactNode;
}

/** Pantalla de acceso: teclado, desplazamiento y una columna centrada de ancho acotado. */
export function AuthScreen({ title, onBack, children }: AuthScreenProps) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();

  return (
    <KeyboardAvoidingView
      style={[styles.screen, { backgroundColor: theme.background }]}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      {title ? <ScreenHeader title={title} onBack={onBack} /> : null}
      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={[
          styles.content,
          {
            paddingTop: title ? Spacing.three : insets.top + Spacing.five,
            paddingBottom: insets.bottom + Spacing.five,
          },
        ]}
      >
        <View style={styles.form}>
          {children}
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: { flexGrow: 1, paddingHorizontal: Spacing.four },
  form: { width: '100%', maxWidth: FORM_MAX_WIDTH, alignSelf: 'center', gap: Spacing.three },
});
