import { Bus } from 'lucide-react-native';
import { StyleSheet, Text, View } from 'react-native';

import { Border, Spacing, Type } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

export interface MapLegendProps {
  /** Código de la línea elegida; null si no hay línea. */
  lineCode: string | null;
  loadingLine: boolean;
  busCount: number;
  staleCount: number;
  stopCount: number;
  loadingStops: boolean;
}

/** Leyenda del mapa: buses de la línea elegida y paraderos cercanos, con el mismo dibujo que sus marcadores. */
export function MapLegend({ lineCode, loadingLine, busCount, staleCount, stopCount, loadingStops }: MapLegendProps) {
  const theme = useTheme();

  const busesTitle =
    lineCode === null
      ? 'Elige una línea para ver sus buses'
      : loadingLine
        ? `Cargando línea ${lineCode}…`
        : `${busCount} ${busCount === 1 ? 'bus' : 'buses'} en la línea ${lineCode}${
            staleCount > 0 ? `, ${staleCount} sin señal` : ''
          }`;

  const stopsTitle = loadingStops
    ? 'Cargando paraderos…'
    : `${stopCount} ${stopCount === 1 ? 'paradero cercano' : 'paraderos cercanos'}`;

  return (
    <View style={styles.legend}>
      <View style={styles.item}>
        <Bus size={22} color={theme.text} strokeWidth={2} aria-hidden />
        <View style={styles.textBox}>
          <Text style={[styles.title, { color: theme.text }]}>{busesTitle}</Text>
          <Text style={[styles.description, { color: theme.textSecondary }]}>
            {lineCode === null ? 'Selecciona un código arriba' : 'Posición en tiempo real'}
          </Text>
        </View>
      </View>

      <View style={styles.item}>
        <View style={[styles.stopIcon, { backgroundColor: theme.text, borderColor: theme.border }]} />
        <View style={styles.textBox}>
          <Text style={[styles.title, { color: theme.text }]}>{stopsTitle}</Text>
          <Text style={[styles.description, { color: theme.textSecondary }]}>Radio de 3 km</Text>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  legend: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: Spacing.three,
    gap: 12,
  },
  item: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
  },
  textBox: {
    flex: 1,
  },
  // Mismo aspecto que el paradero del mapa (punto oscuro con borde).
  stopIcon: {
    width: 14,
    height: 14,
    borderRadius: 7,
    borderWidth: Border.strong,
    marginHorizontal: 5,
  },
  title: {
    fontSize: Type.caption.fontSize,
    fontWeight: 'bold',
  },
  description: {
    fontSize: Type.caption.fontSize,
    marginTop: 3,
  },
});
