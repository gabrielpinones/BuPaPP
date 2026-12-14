import { useRouter } from 'expo-router';
import { BellOff, LogOut } from 'lucide-react-native';
import { useMemo, useState } from 'react';
import { ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import MapView from '@/components/map/MapView';
import { routePolyline, stopMarker, vehicleMarker } from '@/components/map/markers';
import { DEFAULT_CENTER, type MapMarker, type MapPolyline } from '@/components/map/types';
import { describeUnlinkError, formatVehicleLabel } from '@/components/passenger/errors';
import { stopRequestCopy, type StopRequestNotice } from '@/components/passenger/stopRequestCopy';
import { pickStatusNotice, pickStopRequests } from '@/components/passenger/stopRequests';
import { TripActions } from '@/components/passenger/TripActions';
import { TripHeader } from '@/components/passenger/TripHeader';
import {
  ClosedTripView,
  NoTripView,
  TripLoadErrorView,
} from '@/components/passenger/TripStateViews';
import { TripStopPicker } from '@/components/passenger/TripStopPicker';
import { useStopRequestActions } from '@/components/passenger/use-stop-request-actions';
import { BANNER_ICONS, Banner, ConfirmDialog, ScreenState } from '@/components/ui';
import { Border, Radius, Spacing } from '@/constants/theme';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { useTheme } from '@/hooks/use-theme';
import { useActiveTrip } from '@/services/activeTrip';

const DESKTOP_BREAKPOINT = 900;
const DESKTOP_PANEL_WIDTH = 420;

export default function ViajeScreen() {
  const router = useRouter();
  const theme = useTheme();
  const dark = useColorScheme() === 'dark';
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const isWide = width >= DESKTOP_BREAKPOINT;

  const activeTrip = useActiveTrip();

  const [confirmUnlink, setConfirmUnlink] = useState(false);
  const [unlinking, setUnlinking] = useState(false);
  const [unlinkError, setUnlinkError] = useState<string | null>(null);
  // Id de la solicitud que se pregunta cancelar: una solicitud nueva no hereda el diálogo.
  const [confirmCancelId, setConfirmCancelId] = useState<number | null>(null);

  const link = activeTrip.link;
  const trip = link?.trip ?? null;
  const lineDetail = activeTrip.lineDetail;

  const { open: openRequest, latestClosed: latestClosedRequest } = useMemo(
    () => pickStopRequests(link?.requests ?? []),
    [link?.requests],
  );

  const actions = useStopRequestActions(link, openRequest, latestClosedRequest);
  const { selectedStop, submitting, cancelling } = actions;

  const activeRoute = useMemo(() => {
    if (!lineDetail || !trip) return null;
    return (
      lineDetail.routes.find((route) => route.isActive && route.direction === trip.direction) ??
      lineDetail.routes.find((route) => route.isActive) ??
      null
    );
  }, [lineDetail, trip]);

  const polylines = useMemo<MapPolyline[]>(
    () => (activeRoute ? routePolyline(`trip-route-${activeRoute.id}`, activeRoute, lineDetail?.color) : []),
    [activeRoute, lineDetail?.color],
  );

  const highlightedStopId = openRequest ? openRequest.stopId : (selectedStop?.stopId ?? null);

  const markers = useMemo<MapMarker[]>(() => {
    if (!link || !trip) return [];
    const stopMarkers = link.stops.map((stop) =>
      stopMarker(
        { ...stop, id: stop.stopId },
        stop.stopId === highlightedStopId,
        stop.stopId === highlightedStopId ? 2 : undefined,
      ),
    );

    if (!trip.position) return stopMarkers;

    return [
      ...stopMarkers,
      vehicleMarker(
        `trip-vehicle-${trip.id}`,
        trip.position,
        formatVehicleLabel(trip.vehicleIdentifier),
        `Línea ${trip.line.code}`,
        lineDetail?.color,
      ),
    ];
  }, [link, trip, highlightedStopId, lineDetail?.color]);

  // Sin useMemo: MapView solo reacciona a lat/lng, y el React Compiler memoiza este cálculo.
  const firstStop = link?.stops[0];
  const mapCenter = selectedStop
    ? { lat: selectedStop.latitude, lng: selectedStop.longitude }
    : trip?.position
      ? { lat: trip.position.latitude, lng: trip.position.longitude }
      : firstStop
        ? { lat: firstStop.latitude, lng: firstStop.longitude }
        : DEFAULT_CENTER;

  const handleMarkerPress = (marker: MapMarker) => {
    if (marker.kind !== 'stop' || openRequest || submitting) return;
    const id = Number(marker.id.replace(/^stop-/, ''));
    if (Number.isInteger(id) && id > 0) {
      actions.selectStop(id);
    }
  };

  const handleConfirmUnlink = async () => {
    if (unlinking) return;
    setUnlinking(true);
    setUnlinkError(null);

    try {
      await activeTrip.unlink();
      actions.reset();
      setConfirmUnlink(false);
    } catch (error) {
      setUnlinkError(describeUnlinkError(error));
    } finally {
      setUnlinking(false);
    }
  };

  const handleConfirmCancel = async () => {
    await actions.cancelOpenRequest();
    setConfirmCancelId(null);
  };

  if (activeTrip.phase === 'loading') {
    return (
      <ScreenState
        status="loading"
        label="Cargando tu viaje…"
        accessibilityLabel="Cargando tu viaje"
      />
    );
  }

  if (activeTrip.phase === 'error') {
    return (
      <TripLoadErrorView
        title={activeTrip.loadError?.title ?? 'No pudimos cargar tu viaje.'}
        message={
          activeTrip.loadError?.message ?? 'Revisa tu conexión a internet e inténtalo de nuevo.'
        }
        onRetry={activeTrip.reload}
      />
    );
  }

  if (activeTrip.phase === 'closed' && activeTrip.closedSummary) {
    return (
      <ClosedTripView
        summary={activeTrip.closedSummary}
        onBackToMap={() => {
          activeTrip.dismissClosed();
          router.replace('/home');
        }}
        onBoardAnother={() => {
          activeTrip.dismissClosed();
          router.push('/viaje/vincular');
        }}
      />
    );
  }

  if (activeTrip.phase !== 'active' || !link || !trip) {
    return <NoTripView onBoard={() => router.push('/viaje/vincular')} />;
  }

  const staleNotice: StopRequestNotice | null =
    !confirmUnlink && trip.position?.stale && trip.position.at
      ? stopRequestCopy.stale(trip.position.at, activeTrip.signalTick)
      : null;
  const statusNotice = pickStatusNotice(link, actions.actionNotice, actions.dismissedClosedId);

  const showFooterAction =
    link.stops.length > 0 && (!openRequest || openRequest.status === 'SENT');
  const mobileMapHeight = Math.max(190, Math.round((height - insets.top) * 0.34));

  const mapElement = (
    <MapView
      markers={markers}
      polylines={polylines}
      fitToPolylines={selectedStop === null && polylines.length > 0}
      center={mapCenter}
      zoom={selectedStop ? 16 : 14}
      onMarkerPress={handleMarkerPress}
      dark={dark}
    />
  );

  const panelBody = (
    <>
      {!isWide ? (
        <View aria-hidden style={[styles.sheetHandle, { backgroundColor: theme.border }]} />
      ) : null}

      <TripHeader
        trip={trip}
        lineDetail={lineDetail}
        isWide={isWide}
        onExit={() => {
          setUnlinkError(null);
          setConfirmUnlink(true);
        }}
      />

      <ScrollView
        style={styles.stopsScroll}
        contentContainerStyle={styles.stopsContent}
        keyboardShouldPersistTaps="handled"
      >
        {staleNotice ? (
          <Banner
            variant={staleNotice.variant}
            icon={BANNER_ICONS[staleNotice.variant]}
            title={staleNotice.title}
            message={staleNotice.message}
          />
        ) : null}

        {statusNotice ? (
          <Banner
            variant={statusNotice.variant}
            icon={BANNER_ICONS[statusNotice.variant]}
            title={statusNotice.title}
            message={statusNotice.message}
          />
        ) : null}

        <TripStopPicker
          stops={link.stops}
          selectedStopId={selectedStop?.stopId ?? null}
          openRequest={openRequest}
          disabled={submitting || cancelling}
          onSelectStop={actions.selectStop}
        />
      </ScrollView>

      {showFooterAction ? (
        <TripActions
          openRequest={openRequest}
          selectedStop={selectedStop}
          submitting={submitting}
          cancelling={cancelling}
          onRequest={() => void actions.requestSelectedStop()}
          onCancel={() => setConfirmCancelId(openRequest?.id ?? null)}
        />
      ) : null}
    </>
  );

  return (
    <View
      style={[
        isWide ? styles.wideScreen : styles.screen,
        { backgroundColor: theme.background },
      ]}
    >
      {isWide ? (
        <>
          <View style={styles.wideMap}>{mapElement}</View>
          <View
            style={[
              styles.widePanel,
              { backgroundColor: theme.background, borderLeftColor: theme.border },
            ]}
          >
            {panelBody}
          </View>
        </>
      ) : (
        <>
          <View style={{ height: mobileMapHeight + Radius.xl, paddingTop: insets.top }}>
            {mapElement}
          </View>
          <View
            style={[
              styles.mobileSheet,
              { backgroundColor: theme.background, borderColor: theme.border },
            ]}
          >
            {panelBody}
          </View>
        </>
      )}

      <ConfirmDialog
        visible={openRequest?.status === 'SENT' && openRequest.id === confirmCancelId}
        destructive
        icon={BellOff}
        title="¿Cancelar tu solicitud de parada?"
        message={
          openRequest?.stop?.name
            ? `Ya no te avisaremos antes de llegar a ${openRequest.stop.name}.`
            : 'Ya no te avisaremos antes de llegar a tu parada.'
        }
        confirmLabel="Cancelar solicitud"
        cancelLabel="Volver"
        loading={cancelling}
        onConfirm={() => void handleConfirmCancel()}
        onCancel={() => {
          if (!cancelling) setConfirmCancelId(null);
        }}
      />

      <ConfirmDialog
        visible={confirmUnlink}
        destructive
        icon={LogOut}
        title="¿Salir del bus?"
        message={
          openRequest
            ? 'Dejarás de recibir avisos de tu parada. Tu solicitud de parada se cancelará.'
            : 'Dejarás de recibir avisos de tu parada.'
        }
        confirmLabel="Salir del bus"
        cancelLabel="Cancelar"
        loading={unlinking}
        error={unlinkError ?? undefined}
        onConfirm={() => void handleConfirmUnlink()}
        onCancel={() => {
          if (!unlinking) {
            setConfirmUnlink(false);
            setUnlinkError(null);
          }
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
  },
  wideScreen: {
    flex: 1,
    flexDirection: 'row',
  },
  wideMap: {
    flex: 1,
    minWidth: 0,
  },
  widePanel: {
    width: DESKTOP_PANEL_WIDTH,
    borderLeftWidth: Border.thin,
    zIndex: 1,
  },
  mobileSheet: {
    flex: 1,
    position: 'relative',
    zIndex: 1,
    marginTop: -Radius.xl,
    borderTopLeftRadius: Radius.xl,
    borderTopRightRadius: Radius.xl,
    borderWidth: Border.thin,
    borderBottomWidth: 0,
    overflow: 'hidden',
  },
  sheetHandle: {
    alignSelf: 'center',
    width: 40,
    height: 4,
    borderRadius: Radius.pill,
    marginTop: Spacing.two,
  },
  stopsScroll: {
    flex: 1,
  },
  stopsContent: {
    padding: Spacing.three,
    gap: Spacing.three,
  },
});
