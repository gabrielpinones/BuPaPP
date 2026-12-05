import { Star } from 'lucide-react-native';
import type { ReactNode } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { Border, Spacing, Type } from '@/constants/theme';
import { useKeyboardFocusRing } from '@/hooks/use-keyboard-focus-ring';
import { useTheme } from '@/hooks/use-theme';
import type { LineSummary } from '@/services/networkService';

interface ChipProps {
  label: string;
  accessibilityLabel: string;
  /** Sin valor el chip no es seleccionable (no anuncia estado). */
  selected?: boolean;
  leading: ReactNode;
  onPress: () => void;
}

function Chip({ label, accessibilityLabel, selected, leading, onPress }: ChipProps) {
  const theme = useTheme();
  const { handlers, ringStyle } = useKeyboardFocusRing();

  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={selected === undefined ? undefined : { selected }}
      accessibilityLabel={accessibilityLabel}
      {...handlers}
      style={[
        styles.chip,
        { backgroundColor: selected ? theme.primary : theme.background, borderColor: theme.border },
        ringStyle,
      ]}
    >
      {leading}
      <Text style={[styles.chipText, { color: selected ? theme.onPrimary : theme.text }]}>{label}</Text>
    </Pressable>
  );
}

export interface LineChipsProps {
  lines: LineSummary[];
  selectedLineId: number | null;
  onSelect: (lineId: number) => void;
  /** Con valor se agrega al final el chip «Favoritos». */
  onOpenFavorites?: () => void;
}

/** Fila deslizable de códigos de línea; el color de cada línea va en un punto junto al código. */
export function LineChips({ lines, selectedLineId, onSelect, onOpenFavorites }: LineChipsProps) {
  const theme = useTheme();

  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      style={styles.scroll}
      contentContainerStyle={styles.content}
    >
      {lines.map((line) => (
        <Chip
          key={line.id}
          label={line.code}
          accessibilityLabel={`Línea ${line.code}`}
          selected={line.id === selectedLineId}
          leading={<View style={[styles.dot, { backgroundColor: line.color || theme.primary }]} />}
          onPress={() => onSelect(line.id)}
        />
      ))}
      {onOpenFavorites ? (
        <Chip
          label="Favoritos"
          accessibilityLabel="Favoritos"
          leading={<Star size={16} color={theme.text} strokeWidth={2} aria-hidden />}
          onPress={onOpenFavorites}
        />
      ) : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  scroll: {
    marginTop: 12,
  },
  content: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    paddingRight: Spacing.one,
  },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderWidth: Border.thin,
    borderRadius: 18,
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  dot: {
    width: 10,
    height: 10,
    borderRadius: 5,
  },
  chipText: {
    fontSize: Type.caption.fontSize,
    fontWeight: '700',
  },
});
