import type { LucideIcon } from 'lucide-react-native';
import { StyleSheet, Text, View } from 'react-native';

import { Spacing, Type } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

import { Button, type ButtonProps } from './Button';

export interface EmptyStateProps {
  icon: LucideIcon;
  title: string;
  message: string;
  action: Pick<ButtonProps, 'label' | 'onPress' | 'variant'>;
}

/** Lista vacía: ícono, título h2, explicación y una acción centrada. */
export function EmptyState({ icon: Icon, title, message, action }: EmptyStateProps) {
  const theme = useTheme();

  return (
    <View style={styles.empty}>
      <Icon size={40} color={theme.text} strokeWidth={2} aria-hidden />
      <Text role="heading" aria-level={2} style={[Type.title, styles.centerText, { color: theme.text }]}>
        {title}
      </Text>
      <Text style={[Type.body, styles.centerText, { color: theme.textSecondary }]}>{message}</Text>
      <Button {...action} fullWidth={false} style={styles.centerButton} />
    </View>
  );
}

const styles = StyleSheet.create({
  empty: {
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.three,
    paddingHorizontal: Spacing.four,
    paddingVertical: Spacing.five,
  },
  centerText: {
    textAlign: 'center',
  },
  centerButton: {
    alignSelf: 'center',
  },
});
