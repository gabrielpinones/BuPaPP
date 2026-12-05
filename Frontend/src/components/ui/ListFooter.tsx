import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';

import { Spacing, Type } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

import { Banner, BANNER_ICONS } from './Banner';
import { Button } from './Button';

export interface ListFooterProps {
  loading: boolean;
  /** «Cargando más avisos»: lo lee el lector y se muestra con «…». */
  loadingLabel: string;
  error: { title: string; message?: string } | null;
  onRetry: () => void;
}

/** Pie de una lista paginada: spinner mientras trae la página siguiente, o el error con Reintentar. */
export function ListFooter({ loading, loadingLabel, error, onRetry }: ListFooterProps) {
  const theme = useTheme();

  if (loading) {
    return (
      <View style={styles.loading}>
        <ActivityIndicator size="small" color={theme.primary} accessibilityLabel={loadingLabel} />
        <Text style={[Type.caption, { color: theme.textSecondary }]}>{`${loadingLabel}…`}</Text>
      </View>
    );
  }

  if (!error) return null;

  return (
    <View style={styles.error}>
      <Banner variant="error" icon={BANNER_ICONS.error} title={error.title} message={error.message} />
      <Button
        label="Reintentar"
        variant="secondary"
        fullWidth={false}
        style={styles.centerButton}
        onPress={onRetry}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  loading: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.two,
    paddingVertical: Spacing.four,
  },
  error: {
    alignItems: 'center',
    gap: Spacing.two,
    padding: Spacing.three,
  },
  centerButton: {
    alignSelf: 'center',
  },
});
