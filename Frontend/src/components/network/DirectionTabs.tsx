import { Check } from 'lucide-react-native';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Border, Radius, Touch, Type } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import type { RouteDirection } from '@/services/networkService';

export interface DirectionTabsProps {
  directions: RouteDirection[];
  value: RouteDirection;
  onChange: (direction: RouteDirection) => void;
}

const LABELS: Record<RouteDirection, string> = { OUTBOUND: 'Ida', INBOUND: 'Vuelta' };

/** Selector Ida / Vuelta. La opción elegida lleva relleno, ✓ y aria-selected: no depende del color. */
export function DirectionTabs({ directions, value, onChange }: DirectionTabsProps) {
  const theme = useTheme();

  return (
    <View
      role="tablist"
      accessibilityLabel="Dirección del recorrido"
      style={[styles.row, { borderColor: theme.border }]}
    >
      {directions.map((direction, index) => {
        const selected = direction === value;
        return (
          <Pressable
            key={direction}
            role="tab"
            aria-selected={selected}
            accessibilityState={{ selected }}
            accessibilityLabel={LABELS[direction]}
            onPress={() => onChange(direction)}
            style={({ pressed }) => [
              styles.tab,
              index > 0 && { borderLeftWidth: Border.thin, borderLeftColor: theme.border },
              { backgroundColor: selected ? theme.backgroundSelected : theme.background },
              pressed && styles.pressed,
            ]}
          >
            {selected ? <Check size={20} color={theme.textSelected} strokeWidth={2.5} aria-hidden /> : null}
            <Text style={[Type.bodyStrong, { color: selected ? theme.textSelected : theme.text }]}>
              {LABELS[direction]}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    borderWidth: Border.thin,
    borderRadius: Radius.pill,
    overflow: 'hidden',
  },
  tab: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    minHeight: Touch.min,
    paddingHorizontal: 16,
  },
  pressed: { opacity: 0.85 },
});
