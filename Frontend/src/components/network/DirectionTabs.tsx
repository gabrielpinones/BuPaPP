import { StyleSheet, View } from 'react-native';

import { TabButton } from '@/components/ui';
import { Border, Radius, Touch } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import type { RouteDirection } from '@/services/networkService';

export interface DirectionTabsProps {
  directions: RouteDirection[];
  value: RouteDirection;
  onChange: (direction: RouteDirection) => void;
}

export const LABELS: Record<RouteDirection, string> = { OUTBOUND: 'Ida', INBOUND: 'Vuelta' };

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
          <TabButton
            key={direction}
            label={LABELS[direction]}
            selected={selected}
            onPress={() => onChange(direction)}
            color={selected ? theme.textSelected : theme.text}
            style={({ pressed }) => [
              styles.tab,
              index === 0 && styles.firstTab,
              index === directions.length - 1 && styles.lastTab,
              index > 0 && { borderLeftWidth: Border.thin, borderLeftColor: theme.border },
              { backgroundColor: selected ? theme.backgroundSelected : theme.background },
              pressed && styles.pressed,
            ]}
          />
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
  // Sin overflow hidden en la fila: recortaría el anillo de foco, que se dibuja fuera de la pestaña.
  firstTab: { borderTopLeftRadius: Radius.pill, borderBottomLeftRadius: Radius.pill },
  lastTab: { borderTopRightRadius: Radius.pill, borderBottomRightRadius: Radius.pill },
  pressed: { opacity: 0.85 },
});
