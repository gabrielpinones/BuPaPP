import { Bus, ScanLine } from 'lucide-react-native';
import type { ReactNode } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ACCOUNT_MAX_WIDTH } from '@/components/account/AccountScreen';
import { LineCode } from '@/components/network/LineCode';
import { formatVehicleLabel } from '@/components/passenger/errors';
import { historyCopy } from '@/components/passenger/stopRequestCopy';
import type { ClosedTripSummary } from '@/components/passenger/use-active-trip';
import { BANNER_ICONS, Banner, Button, Card } from '@/components/ui';
import { Border, Radius, Spacing, Type } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

function StateScroll({ children }: { children: ReactNode }) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();

  return (
    <ScrollView
      style={[styles.screen, { backgroundColor: theme.background }]}
      contentContainerStyle={[
        styles.stateScroll,
        {
          paddingTop: insets.top + Spacing.five,
          paddingBottom: insets.bottom + Spacing.five,
        },
      ]}
    >
      <View style={styles.stateColumn}>{children}</View>
    </ScrollView>
  );
}

export interface TripLoadErrorViewProps {
  title: string;
  message: string;
  onRetry: () => void;
}

/** No se pudo cargar el viaje en curso. */
export function TripLoadErrorView({ title, message, onRetry }: TripLoadErrorViewProps) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();

  return (
    <View
      style={[
        styles.centerScreen,
        { backgroundColor: theme.background, paddingTop: insets.top + Spacing.four },
      ]}
    >
      <View style={styles.stateColumn}>
        <Banner variant="error" icon={BANNER_ICONS.error} title={title} message={message} />
        <Button label="Reintentar" onPress={onRetry} />
      </View>
    </View>
  );
}

export interface ClosedTripViewProps {
  summary: ClosedTripSummary;
  onBackToMap: () => void;
  onBoardAnother: () => void;
}

/** Resumen del viaje que terminó o se canceló mientras el pasajero iba vinculado. */
export function ClosedTripView({ summary, onBackToMap, onBoardAnother }: ClosedTripViewProps) {
  const theme = useTheme();
  const isCancelled = summary.endReason === 'TRIP_CANCELLED';
  const vehicleTitle = formatVehicleLabel(summary.trip.vehicleIdentifier);
  const req = summary.latestRequest;
  const reqStopName = req?.stop?.name ?? 'tu parada';

  return (
    <StateScroll>
      <LineCode code={summary.trip.line.code} color={summary.lineDetail?.color ?? ''} />

      {isCancelled ? (
        <Banner
          variant="error"
          icon={BANNER_ICONS.error}
          title="El viaje se canceló"
          message={`${vehicleTitle} de la línea ${summary.trip.line.code} detuvo su recorrido antes de terminar.`}
        />
      ) : (
        <View style={styles.header}>
          <Text role="heading" aria-level={1} style={[Type.title, { color: theme.text }]}>
            El recorrido terminó
          </Text>
          <Text style={[Type.body, { color: theme.textSecondary }]}>
            {`${vehicleTitle} de la línea ${summary.trip.line.code} terminó su recorrido.`}
          </Text>
        </View>
      )}

      <Card>
        <Text style={[Type.bodyStrong, { color: theme.text }]}>
          {req ? historyCopy.requested(reqStopName) : historyCopy.noRequest}
        </Text>
        {req?.closeReason ? (
          <Text style={[Type.body, { color: theme.textSecondary }]}>
            {historyCopy.closed(req.closeReason, reqStopName)}
          </Text>
        ) : null}
      </Card>

      <View style={styles.actions}>
        <Button label="Volver al mapa" onPress={onBackToMap} />
        <Button variant="secondary" label="Subir a otro bus" onPress={onBoardAnother} />
      </View>
    </StateScroll>
  );
}

/** El pasajero no va vinculado a ningún bus. */
export function NoTripView({ onBoard }: { onBoard: () => void }) {
  const theme = useTheme();

  return (
    <StateScroll>
      <View
        aria-hidden
        style={[styles.emptyIconBox, { backgroundColor: theme.surface, borderColor: theme.border }]}
      >
        <Bus size={30} color={theme.text} strokeWidth={2} aria-hidden />
      </View>
      <View style={styles.header}>
        <Text role="heading" aria-level={1} style={[Type.title, { color: theme.text }]}>
          Aún no vas en un bus
        </Text>
        <Text style={[Type.body, { color: theme.textSecondary }]}>
          Escanea el código QR al subir o escribe el código del bus para pedir tu parada y
          seguir el recorrido.
        </Text>
      </View>
      <Button label="Subir al bus" icon={ScanLine} onPress={onBoard} />
    </StateScroll>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
  },
  centerScreen: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: Spacing.four,
    gap: Spacing.three,
  },
  stateScroll: {
    flexGrow: 1,
    justifyContent: 'center',
    paddingHorizontal: Spacing.three,
  },
  stateColumn: {
    width: '100%',
    maxWidth: ACCOUNT_MAX_WIDTH,
    alignSelf: 'center',
    gap: Spacing.four,
  },
  emptyIconBox: {
    width: 64,
    height: 64,
    borderRadius: Radius.pill,
    borderWidth: Border.thin,
    alignItems: 'center',
    justifyContent: 'center',
  },
  header: {
    gap: Spacing.two,
  },
  actions: {
    gap: Spacing.two,
  },
});
