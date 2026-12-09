import { ChevronDown, ChevronUp, type LucideIcon } from 'lucide-react-native';
import type { ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Card } from '@/components/ui';
import { Radius, Spacing, Touch, Type } from '@/constants/theme';
import { useKeyboardFocusRing } from '@/hooks/use-keyboard-focus-ring';
import { useTheme } from '@/hooks/use-theme';

interface Props {
  icon: LucideIcon;
  title: string;
  description: string;
  trailing?: string | null;
  expanded: boolean;
  onToggle: () => void;
  children: ReactNode;
}

export default function ExpandableSection({
  icon: Icon,
  title,
  description,
  trailing,
  expanded,
  onToggle,
  children,
}: Props) {
  const theme = useTheme();
  const focus = useKeyboardFocusRing();
  const Chevron = expanded ? ChevronUp : ChevronDown;
  const label = trailing && trailing !== '…' ? `${title}, ${trailing}` : `${title}. ${description}`;

  return (
    <Card>
      <Pressable
        role="button"
        accessibilityLabel={label}
        aria-expanded={expanded}
        onPress={onToggle}
        {...focus.handlers}
        style={[styles.header, focus.ringStyle]}
      >
        <Icon size={26} color={theme.text} strokeWidth={2} aria-hidden />
        <View style={styles.info}>
          <Text style={[Type.bodyStrong, { color: theme.text }]}>{title}</Text>
          <Text style={[Type.caption, { color: theme.text }]}>{description}</Text>
        </View>
        <View style={styles.right}>
          {trailing ? <Text style={[Type.label, { color: theme.text }]}>{trailing}</Text> : null}
          <Chevron size={22} color={theme.text} strokeWidth={2} aria-hidden />
        </View>
      </Pressable>
      {expanded ? <View style={styles.body}>{children}</View> : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
    minHeight: Touch.min,
    borderRadius: Radius.sm,
  },
  info: { flex: 1, gap: Spacing.one },
  right: { alignItems: 'flex-end', gap: Spacing.one },
  body: { marginTop: Spacing.two },
});
