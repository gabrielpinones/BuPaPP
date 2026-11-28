import { ChevronRight } from 'lucide-react-native';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Border, Touch, Type } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

export interface TimelineStop {
  id: number;
  code: string;
  name: string;
}

export interface StopTimelineProps {
  stops: TimelineStop[];
  onPressStop: (id: number) => void;
}

const NODE = 20;

/** Paraderos de un recorrido en orden, con riel y puntos en los tokens del tema; cada fila abre su detalle. */
export function StopTimeline({ stops, onPressStop }: StopTimelineProps) {
  const theme = useTheme();

  return (
    <View>
      {stops.map((stop, index) => (
        <Pressable
          key={`${stop.id}-${index}`}
          role="button"
          accessibilityLabel={`${stop.name}, paradero ${stop.code}. Ver paradero`}
          onPress={() => onPressStop(stop.id)}
          style={({ pressed }) => [styles.row, pressed && styles.pressed]}
        >
          <View aria-hidden style={styles.rail}>
            <View
              style={[styles.segment, { backgroundColor: index === 0 ? 'transparent' : theme.border }]}
            />
            <View style={[styles.node, { backgroundColor: theme.background, borderColor: theme.border }]} />
            <View
              style={[
                styles.segment,
                { backgroundColor: index === stops.length - 1 ? 'transparent' : theme.border },
              ]}
            />
          </View>
          <Text style={[Type.body, styles.name, { color: theme.text }]}>{stop.name}</Text>
          <Text style={[Type.caption, styles.center, { color: theme.textSecondary }]}>{stop.code}</Text>
          <View aria-hidden style={styles.center}>
            <ChevronRight size={20} color={theme.text} strokeWidth={2} />
          </View>
        </Pressable>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'stretch',
    gap: 12,
    minHeight: Touch.min + 8,
  },
  pressed: { opacity: 0.7 },
  rail: { width: NODE, alignItems: 'center' },
  segment: { flex: 1, width: Border.strong },
  node: {
    width: NODE,
    height: NODE,
    borderRadius: NODE / 2,
    borderWidth: Border.strong,
  },
  center: { alignSelf: 'center' },
  name: { flex: 1, alignSelf: 'center', paddingVertical: 8 },
});
