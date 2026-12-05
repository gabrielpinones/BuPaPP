import { LogOut } from 'lucide-react-native';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { LineCode } from '@/components/network/LineCode';
import { formatDirectionSubtitle, formatVehicleLabel } from '@/components/passenger/errors';
import { Border, Radius, Spacing, Touch, Type } from '@/constants/theme';
import { useKeyboardFocusRing } from '@/hooks/use-keyboard-focus-ring';
import { useTheme } from '@/hooks/use-theme';
import type { LinkTripSummary } from '@/services/linksService';
import type { LineDetail } from '@/services/networkService';

export interface TripHeaderProps {
  trip: LinkTripSummary;
  lineDetail: LineDetail | null;
  /** En pantalla ancha el panel llega hasta arriba y absorbe el área segura. */
  isWide: boolean;
  onExit: () => void;
}

/** Línea, bus y sentido del viaje en curso, con el botón para salir del bus. */
export function TripHeader({ trip, lineDetail, isWide, onExit }: TripHeaderProps) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const { handlers: focusHandlers, ringStyle } = useKeyboardFocusRing();

  return (
    <View
      style={[
        styles.header,
        { borderBottomColor: theme.border },
        isWide && { paddingTop: insets.top + Spacing.three },
      ]}
    >
      <LineCode code={trip.line.code} color={lineDetail?.color ?? ''} />
      <View style={styles.texts}>
        <Text role="heading" aria-level={1} style={[Type.heading, { color: theme.text }]}>
          {formatVehicleLabel(trip.vehicleIdentifier)}
        </Text>
        <Text style={[Type.body, { color: theme.textSecondary }]}>
          {formatDirectionSubtitle(trip.direction, trip.line.name, lineDetail)}
        </Text>
      </View>
      <Pressable
        role="button"
        accessibilityLabel="Salir del bus"
        onPress={onExit}
        {...focusHandlers}
        style={({ pressed }) => [
          styles.exitButton,
          { backgroundColor: theme.surface, borderColor: theme.border },
          pressed && styles.exitPressed,
          ringStyle,
        ]}
      >
        <LogOut size={18} color={theme.text} strokeWidth={2} aria-hidden />
        <Text style={[Type.bodyStrong, { color: theme.text }]}>Salir</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: Spacing.two + 4,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.two + 4,
    borderBottomWidth: Border.thin,
  },
  texts: {
    flex: 1,
    minWidth: 110,
    gap: Spacing.half,
  },
  exitButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.one + 2,
    minHeight: Touch.min,
    paddingHorizontal: Spacing.three,
    borderRadius: Radius.pill,
    borderWidth: Border.thin,
  },
  exitPressed: {
    transform: [{ scale: 0.96 }],
  },
});
