import { ArrowLeft, X } from 'lucide-react-native';
import type { ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Touch, Type } from '@/constants/theme';
import { useKeyboardFocusRing } from '@/hooks/use-keyboard-focus-ring';
import { useTheme } from '@/hooks/use-theme';

export interface ScreenHeaderProps {
  title: string;
  /** Si existe aparece el botón de volver o cerrar. */
  onBack?: () => void;
  backIcon?: 'back' | 'close';
  backLabel?: string;
  /** Acción opcional a la derecha (debe medir al menos 48 dp). */
  right?: ReactNode;
  /** Suma el área segura superior. Pásalo en false si la pantalla ya la respeta. */
  safeTop?: boolean;
}

export function ScreenHeader({
  title,
  onBack,
  backIcon = 'back',
  backLabel,
  right,
  safeTop = true,
}: ScreenHeaderProps) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const { handlers, ringStyle } = useKeyboardFocusRing();
  const BackIcon = backIcon === 'close' ? X : ArrowLeft;
  const label = backLabel ?? (backIcon === 'close' ? 'Cerrar' : 'Volver');

  return (
    <View
      style={[
        styles.row,
        { backgroundColor: theme.background, paddingTop: 8 + (safeTop ? insets.top : 0) },
      ]}
    >
      {onBack ? (
        <Pressable
          role="button"
          accessibilityLabel={label}
          onPress={onBack}
          hitSlop={4}
          {...handlers}
          style={({ pressed }) => [styles.back, pressed && styles.pressed, ringStyle]}
        >
          <BackIcon size={26} color={theme.text} strokeWidth={2} aria-hidden />
        </Pressable>
      ) : null}
      <Text role="heading" aria-level={1} style={[Type.display, styles.title, { color: theme.text }]}>
        {title}
      </Text>
      {right}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 16,
    paddingBottom: 8,
    minHeight: Touch.min + 16,
  },
  back: {
    width: Touch.min,
    height: Touch.min,
    alignItems: 'center',
    justifyContent: 'center',
    marginLeft: -8,
  },
  pressed: { transform: [{ scale: 0.95 }] },
  title: { flex: 1 },
});
