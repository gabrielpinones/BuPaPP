import type { ReactNode } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';

import { MaxContentWidth, Spacing, Type } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

import { Banner, BANNER_ICONS } from './Banner';

export type ScreenStateProps =
  | {
      status: 'loading';
      /** Texto visible, con «…». */
      label: string;
      accessibilityLabel: string;
    }
  | {
      status: 'error';
      title: string;
      message?: string;
      /** Botones bajo el aviso: Reintentar u otra salida. */
      children: ReactNode;
    };

/** Carga o error que ocupa la pantalla en lugar de la lista o el contenido. */
export function ScreenState(props: ScreenStateProps) {
  const theme = useTheme();

  if (props.status === 'loading') {
    return (
      <View style={[styles.center, { backgroundColor: theme.background }]}>
        <ActivityIndicator
          size="large"
          color={theme.primary}
          accessibilityLabel={props.accessibilityLabel}
        />
        <Text style={[Type.body, { color: theme.text }]}>{props.label}</Text>
      </View>
    );
  }

  return (
    <View style={styles.error}>
      <Banner variant="error" icon={BANNER_ICONS.error} title={props.title} message={props.message} />
      {props.children}
    </View>
  );
}

const styles = StyleSheet.create({
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.three,
    padding: Spacing.four,
  },
  error: {
    width: '100%',
    maxWidth: MaxContentWidth,
    alignSelf: 'center',
    gap: Spacing.three,
    padding: Spacing.four,
  },
});
