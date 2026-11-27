import { useRouter } from 'expo-router';
import type { ReactNode } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ScreenHeader } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

/** Ancho máximo del contenido en las pantallas de cuenta (en web de escritorio). */
export const ACCOUNT_MAX_WIDTH = 560;

export interface AccountScreenProps {
  title: string;
  children: ReactNode;
  /** Por defecto vuelve atrás o, si no hay historial, a /profile. */
  onBack?: () => void;
}

/** Cáscara de las pantallas de cuenta: encabezado con volver y contenido que se desplaza. */
export function AccountScreen({ title, children, onBack }: AccountScreenProps) {
  const theme = useTheme();
  const router = useRouter();
  const insets = useSafeAreaInsets();

  const handleBack =
    onBack ??
    (() => {
      if (router.canGoBack()) router.back();
      else router.dismissTo('/profile');
    });

  return (
    <KeyboardAvoidingView
      style={[styles.screen, { backgroundColor: theme.background }]}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <ScreenHeader title={title} onBack={handleBack} />
      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={[styles.content, { paddingBottom: Spacing.five + insets.bottom }]}
      >
        <View style={styles.column}>{children}</View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: { flexGrow: 1, paddingHorizontal: Spacing.three, paddingTop: Spacing.two },
  column: { width: '100%', maxWidth: ACCOUNT_MAX_WIDTH, alignSelf: 'center', gap: Spacing.four },
});
