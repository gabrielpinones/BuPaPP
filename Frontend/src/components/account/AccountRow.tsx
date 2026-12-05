import { useRouter, type Href } from 'expo-router';
import { ChevronRight, type LucideIcon } from 'lucide-react-native';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Border, Spacing, Touch, Type } from '@/constants/theme';
import { useKeyboardFocusRing } from '@/hooks/use-keyboard-focus-ring';
import { useTheme } from '@/hooks/use-theme';

export interface AccountRowProps {
  icon: LucideIcon;
  title: string;
  subtitle?: string;
  /** Ruta a la que lleva la fila. Si falta y tampoco hay `onPress`, la fila solo informa. */
  href?: Href;
  onPress?: () => void;
  /** Por defecto aparece solo en las filas que se pueden tocar. */
  showChevron?: boolean;
}

/** Fila de una lista de la cuenta: ícono, título, subtítulo y chevrón. */
export function AccountRow({ icon: Icon, title, subtitle, href, onPress, showChevron }: AccountRowProps) {
  const theme = useTheme();
  const router = useRouter();
  const { handlers, ringStyle } = useKeyboardFocusRing();
  const interactive = href !== undefined || onPress !== undefined;
  const chevron = showChevron ?? interactive;

  const content = (
    <>
      <Icon size={24} color={theme.text} strokeWidth={2} aria-hidden />
      <View style={styles.texts}>
        <Text style={[Type.bodyStrong, { color: theme.text }]}>{title}</Text>
        {subtitle ? <Text style={[Type.body, { color: theme.textSecondary }]}>{subtitle}</Text> : null}
      </View>
      {chevron ? <ChevronRight size={24} color={theme.text} strokeWidth={2} aria-hidden /> : null}
    </>
  );
  const rowStyle = [styles.row, { borderBottomColor: theme.border }];

  if (!interactive) return <View style={rowStyle}>{content}</View>;

  return (
    <Pressable
      role={href !== undefined ? 'link' : 'button'}
      accessibilityLabel={subtitle ? `${title}. ${subtitle}` : title}
      onPress={() => {
        if (href !== undefined) router.push(href);
        else onPress?.();
      }}
      {...handlers}
      style={({ pressed }) => [rowStyle, pressed && styles.pressed, ringStyle]}
    >
      {content}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
    minHeight: Touch.min + Spacing.three,
    paddingVertical: Spacing.two + Spacing.one,
    borderBottomWidth: Border.thin,
  },
  texts: { flex: 1, gap: Spacing.half },
  pressed: { transform: [{ scale: 0.99 }] },
});
