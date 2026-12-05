import type { ReactNode } from 'react';
import { StyleSheet, Text } from 'react-native';

import { Card } from '@/components/ui';
import { Spacing, Type } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

export interface SectionCardProps {
  title: string;
  children: ReactNode;
}

export function SectionCard({ title, children }: SectionCardProps) {
  const theme = useTheme();

  return (
    <Card>
      <Text role="heading" aria-level={2} style={[Type.heading, styles.title, { color: theme.text }]}>
        {title}
      </Text>
      {children}
    </Card>
  );
}

/** Subtítulo dentro de una tarjeta. */
export function SectionLabel({ children }: { children: string }) {
  const theme = useTheme();
  return <Text style={[Type.label, styles.label, { color: theme.textSecondary }]}>{children}</Text>;
}

const styles = StyleSheet.create({
  title: { marginBottom: Spacing.one },
  label: { marginTop: Spacing.two },
});
