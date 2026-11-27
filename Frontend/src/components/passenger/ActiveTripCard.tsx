import { BellRing, Check, ChevronRight } from 'lucide-react-native';
import { StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';

import { LineCode } from '@/components/network/LineCode';
import { formatVehicleLabel } from '@/components/passenger/errors';
import { historyCopy } from '@/components/passenger/stopRequestCopy';
import { Card } from '@/components/ui';
import { Border, Radius, Spacing, Type } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import type { LinkTripSummary, StopRequestItem } from '@/services/linksService';

export interface ActiveTripCardProps {
  trip: LinkTripSummary;
  lineColor: string;
  requests: StopRequestItem[];
  onPress: () => void;
  style?: StyleProp<ViewStyle>;
}

/** Tarjeta flotante del viaje en curso sobre el mapa principal (home). */
export function ActiveTripCard({
  trip,
  lineColor,
  requests,
  onPress,
  style,
}: ActiveTripCardProps) {
  const theme = useTheme();
  const vehicleTitle = formatVehicleLabel(trip.vehicleIdentifier);
  const openRequest = requests.find((item) => item.status !== 'CLOSED') ?? null;
  const latestClosed = !openRequest ? (requests.find((item) => item.status === 'CLOSED') ?? null) : null;

  let summaryText = historyCopy.noRequest;
  let pillLabel: string | null = null;
  let PillIcon: typeof Check | null = null;

  if (openRequest && (openRequest.status === 'SENT' || openRequest.status === 'NEXT')) {
    const stopName = openRequest.stop?.name ?? 'tu parada';
    summaryText = historyCopy.requested(stopName);
    pillLabel = historyCopy.open[openRequest.status];
    PillIcon = openRequest.status === 'NEXT' ? BellRing : Check;
  } else if (latestClosed?.closeReason) {
    const stopName = latestClosed.stop?.name ?? 'tu parada';
    summaryText = historyCopy.closed(latestClosed.closeReason, stopName);
  }

  const a11yLabel = `Viaje activo en ${vehicleTitle}, línea ${trip.line.code}. ${summaryText}${pillLabel ? `, ${pillLabel}` : ''}. Ir a tu viaje`;

  return (
    <Card raised onPress={onPress} accessibilityLabel={a11yLabel} style={style}>
      <View style={styles.row}>
        <LineCode code={trip.line.code} color={lineColor} />
        <View style={styles.texts}>
          <View style={styles.topRow}>
            <Text style={[Type.bodyStrong, styles.vehicle, { color: theme.text }]}>
              {vehicleTitle}
            </Text>
            {pillLabel && PillIcon ? (
              <View
                style={[
                  styles.pill,
                  {
                    backgroundColor: theme.backgroundSelected,
                    borderColor: theme.border,
                  },
                ]}
              >
                <PillIcon size={14} color={theme.textSelected} strokeWidth={2.5} aria-hidden />
                <Text style={[Type.label, { color: theme.textSelected }]}>{pillLabel}</Text>
              </View>
            ) : null}
          </View>
          <Text style={[Type.body, { color: theme.textSecondary }]}>{summaryText}</Text>
        </View>
        <ChevronRight size={22} color={theme.text} strokeWidth={2} aria-hidden />
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
  },
  texts: {
    flex: 1,
    minWidth: 0,
    gap: Spacing.half,
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: Spacing.two,
  },
  vehicle: {
    flexShrink: 1,
  },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.one,
    paddingHorizontal: Spacing.two + 2,
    paddingVertical: Spacing.half,
    borderRadius: Radius.pill,
    borderWidth: Border.thin,
  },
});
