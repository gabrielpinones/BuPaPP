import { StyleSheet, Text, View } from 'react-native';

import { Border, Radius, Type } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

export interface LineCodeProps {
  code: string;
  /** Color de la línea (dato del backend): solo la franja decorativa, nunca el fondo del texto. */
  color: string;
}

const COLOR_PATTERN = /^(#[0-9a-fA-F]{3,8}|[a-zA-Z]+)$/;

/** Código de línea: franja del color de la línea y texto en los tokens del tema, con borde. */
export function LineCode({ code, color }: LineCodeProps) {
  const theme = useTheme();
  const stripe = COLOR_PATTERN.test(color) ? color : theme.border;

  return (
    <View style={[styles.box, { backgroundColor: theme.background, borderColor: theme.border }]}>
      <View aria-hidden style={[styles.stripe, { backgroundColor: stripe }]} />
      <Text style={[Type.bodyStrong, styles.code, { color: theme.text }]}>{code}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  box: {
    flexDirection: 'row',
    alignItems: 'stretch',
    alignSelf: 'flex-start',
    minWidth: 56,
    minHeight: 40,
    borderWidth: Border.thin,
    borderRadius: Radius.sm,
    overflow: 'hidden',
  },
  stripe: { width: 10 },
  code: { paddingHorizontal: 10, paddingVertical: 8, textAlignVertical: 'center', fontWeight: '700' },
});
