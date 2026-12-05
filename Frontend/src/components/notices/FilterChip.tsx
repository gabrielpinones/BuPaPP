import { Calendar, ChevronDown } from 'lucide-react-native';
import type { ComponentRef, RefObject } from 'react';
import { Pressable, StyleSheet, Text } from 'react-native';

import { Border, Radius, Spacing, Touch, Type } from '@/constants/theme';
import { useKeyboardFocusRing } from '@/hooks/use-keyboard-focus-ring';
import { useTheme } from '@/hooks/use-theme';

export interface FilterChipProps {
  chipRef: RefObject<ComponentRef<typeof Pressable> | null>;
  label: string;
  accessibilityLabel: string;
  active: boolean;
  leadingCalendar?: boolean;
  onPress: () => void;
}

export function FilterChip({
  chipRef,
  label,
  accessibilityLabel,
  active,
  leadingCalendar = false,
  onPress,
}: FilterChipProps) {
  const theme = useTheme();
  const { handlers, ringStyle } = useKeyboardFocusRing();

  return (
    <Pressable
      ref={chipRef}
      role="button"
      accessibilityLabel={accessibilityLabel}
      onPress={onPress}
      {...handlers}
      style={({ pressed }) => [
        styles.chip,
        {
          backgroundColor: active ? theme.surface : theme.background,
          borderColor: theme.border,
          borderWidth: active ? Border.strong : Border.thin,
        },
        pressed && styles.pressed,
        ringStyle,
      ]}
    >
      {leadingCalendar ? (
        <Calendar size={18} color={theme.text} strokeWidth={2} aria-hidden />
      ) : null}
      <Text
        numberOfLines={1}
        style={[
          Type.label,
          { color: theme.text, fontWeight: active ? '700' : '600' },
        ]}
      >
        {label}
      </Text>
      <ChevronDown size={18} color={theme.text} strokeWidth={2} aria-hidden />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.one + Spacing.half,
    minHeight: Touch.min,
    paddingHorizontal: Spacing.three,
    borderRadius: Radius.pill,
  },
  pressed: {
    transform: [{ scale: 0.98 }],
  },
});
