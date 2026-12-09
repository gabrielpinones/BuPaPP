import { ChevronDown, ChevronUp, type LucideIcon } from 'lucide-react-native';
import type { ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Card } from '@/components/ui';
import { Spacing, Touch, Type } from '@/constants/theme';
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

/** Tarjeta con encabezado tocable que despliega su contenido debajo (lista desplegable). */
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
  const Chevron = expanded ? ChevronUp : ChevronDown;

  return (
    <Card>
      <Pressable
        role="button"
        accessibilityLabel={title}
        accessibilityState={{ expanded }}
        onPress={onToggle}
        style={styles.header}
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
  header: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three, minHeight: Touch.min },
  info: { flex: 1, gap: Spacing.one },
  right: { alignItems: 'flex-end', gap: Spacing.one },
  body: { marginTop: Spacing.two },
});