import { StyleSheet, Text } from 'react-native';

import { Spacing, Type } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

/** Título de una sección de la pantalla. */
export function SectionTitle({ children }: { children: string }) {
  const theme = useTheme();
  return (
    <Text role="heading" aria-level={2} style={[Type.label, styles.title, { color: theme.textSecondary }]}>
      {children}
    </Text>
  );
}

const styles = StyleSheet.create({
  title: { marginBottom: Spacing.one },
});
