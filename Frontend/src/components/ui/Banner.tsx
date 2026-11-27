import { BellRing, CircleAlert, CircleCheck, Clock, type LucideIcon } from 'lucide-react-native';
import { StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';

import { Border, Radius, Type } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

export type BannerVariant = 'error' | 'success' | 'next' | 'stale';

/**
 * El ícono y el título son obligatorios: ninguna variante depende solo del color.
 * `stale` no tiene color propio (borde discontinuo y reloj).
 */
export interface BannerProps {
  variant: BannerVariant;
  icon: LucideIcon;
  title: string;
  message?: string;
  style?: StyleProp<ViewStyle>;
}

/** Íconos estándar de cada variante, para pasarlos a `icon`. */
export const BANNER_ICONS = {
  error: CircleAlert,
  success: CircleCheck,
  next: BellRing,
  stale: Clock,
} as const;

export function Banner({ variant, icon: Icon, title, message, style }: BannerProps) {
  const theme = useTheme();
  // Los colores de aviso no van directo sobre ink: la tarjeta es smoke en los dos temas.
  const accent = variant === 'stale' ? theme.noticeText : theme[variant];
  const isError = variant === 'error';

  return (
    <View
      role={isError ? 'alert' : 'status'}
      accessibilityLiveRegion={isError ? 'assertive' : 'polite'}
      style={[
        styles.card,
        {
          backgroundColor: theme.noticeSurface,
          // stale: el borde discontinuo va en el color de texto (en oscuro mist sobre la tarjeta smoke no se vería).
          borderColor: variant === 'stale' ? theme.noticeText : theme.noticeBorder,
          borderStyle: variant === 'stale' ? 'dashed' : 'solid',
        },
        style,
      ]}
    >
      {variant === 'stale' ? null : <View style={[styles.bar, { backgroundColor: accent }]} />}
      <View style={[styles.content, variant === 'stale' && styles.contentStale]}>
        <Icon size={24} color={accent} strokeWidth={2} aria-hidden style={styles.icon} />
        <View style={styles.texts}>
          <Text style={[Type.bodyStrong, { color: theme.noticeText }]}>{title}</Text>
          {message ? <Text style={[Type.body, { color: theme.noticeText }]}>{message}</Text> : null}
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    flexDirection: 'row',
    alignSelf: 'stretch',
    borderWidth: Border.thin,
    borderRadius: Radius.md,
    overflow: 'hidden',
  },
  bar: { width: 6 },
  content: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
    paddingVertical: 12,
    paddingHorizontal: 14,
  },
  contentStale: { paddingHorizontal: 16 },
  icon: { marginTop: 0 },
  texts: { flex: 1, gap: 2 },
});
