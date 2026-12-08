import type { ComponentRef, ReactNode, Ref } from 'react';
import { Platform, StyleSheet, Text } from 'react-native';

import { Card } from '@/components/ui';
import { Spacing, Type } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

export interface SectionCardProps {
  title: string;
  headingRef?: Ref<ComponentRef<typeof Text>>;
  children: ReactNode;
}

export function SectionCard({ title, headingRef, children }: SectionCardProps) {
  const theme = useTheme();

  return (
    <Card>
      <Text
        ref={headingRef}
        role="heading"
        aria-level={2}
        tabIndex={headingRef && Platform.OS === 'web' ? -1 : undefined}
        style={[Type.heading, styles.title, { color: theme.text }]}
      >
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
