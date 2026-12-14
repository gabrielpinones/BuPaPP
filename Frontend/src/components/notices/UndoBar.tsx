import { X } from 'lucide-react-native';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Border, MaxContentWidth, Radius, Spacing, Touch, Type } from '@/constants/theme';
import { useKeyboardFocusRing } from '@/hooks/use-keyboard-focus-ring';
import { useTheme } from '@/hooks/use-theme';

export interface UndoBarProps {
  visible: boolean;
  onUndo: () => void;
  onClose: () => void;
}

export function UndoBar({ visible, onUndo, onClose }: UndoBarProps) {
  const theme = useTheme();
  const undoFocus = useKeyboardFocusRing();
  const closeFocus = useKeyboardFocusRing();

  return (
    <View role="region" accessibilityLabel="Acciones recientes" style={styles.region}>
      {visible ? (
        <View style={[styles.bar, { backgroundColor: theme.surface, borderColor: theme.border }]}>
          <Text style={[Type.bodyStrong, styles.text, { color: theme.text }]}>Aviso borrado.</Text>
          <Pressable
            role="button"
            accessibilityLabel="Deshacer"
            onPress={onUndo}
            {...undoFocus.handlers}
            style={({ pressed }) => [
              styles.action,
              { backgroundColor: theme.primary },
              pressed && styles.pressed,
              undoFocus.ringStyle,
            ]}
          >
            <Text style={[Type.label, { color: theme.onPrimary }]}>Deshacer</Text>
          </Pressable>
          <Pressable
            role="button"
            accessibilityLabel="Cerrar aviso de borrado"
            onPress={onClose}
            {...closeFocus.handlers}
            style={({ pressed }) => [styles.close, pressed && styles.pressed, closeFocus.ringStyle]}
          >
            <X size={20} color={theme.text} strokeWidth={2} aria-hidden />
          </Pressable>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  region: {
    width: '100%',
    maxWidth: MaxContentWidth,
    alignSelf: 'center',
    paddingHorizontal: Spacing.three,
  },
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    paddingLeft: Spacing.three,
    paddingRight: Spacing.one,
    paddingVertical: Spacing.one,
    marginBottom: Spacing.two,
    borderWidth: Border.thin,
    borderRadius: Radius.md,
  },
  text: {
    flex: 1,
  },
  action: {
    minHeight: Touch.min,
    paddingHorizontal: Spacing.three,
    borderRadius: Radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  close: {
    minWidth: Touch.min,
    minHeight: Touch.min,
    borderRadius: Radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pressed: {
    transform: [{ scale: 0.98 }],
  },
});
