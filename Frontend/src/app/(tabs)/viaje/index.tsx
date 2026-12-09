import { useRouter } from 'expo-router';
import { BellRing, Bus, LogOut, ScanLine } from 'lucide-react-native';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ACCOUNT_MAX_WIDTH } from '@/components/account/AccountScreen';
import { useFocusRing } from '@/components/account/useFocusRing';
import MapView from '@/components/map/MapView';
import { DEFAULT_CENTER, type MapMarker, type MapPolyline } from '@/components/map/types';
import { LineCode } from '@/components/network/LineCode';
import {
  describeCancelRequestError,
  describeStopRequestError,
  describeUnlinkError,
  formatDirectionSubtitle,
  formatVehicleLabel,
  isApiCode,
  isTransientRequestError,
} from '@/components/passenger/errors';
import {
  historyCopy,
  stopRequestCopy,
  type StopRequestNotice,
} from '@/components/passenger/stopRequestCopy';
import { TripStopPicker } from '@/components/passenger/TripStopPicker';
import {
  applyCancelledStopRequest,
  applyCreatedStopRequest,
  getActiveTripSnapshot,
  syncActiveLink,
  useActiveTrip,
} from '@/components/passenger/use-active-trip';
import { BANNER_ICONS, Banner, Button, Card, ConfirmDialog } from '@/components/ui';
import { Border, Radius, Spacing, Touch, Type } from '@/constants/theme';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { useTheme } from '@/hooks/use-theme';
import {
  cancelStopRequest,
  newIdempotencyKey,
  requestStop,
  type LinkState,
} from '@/services/linksService';
import { routeToCoords } from '@/services/networkService';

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
  const { handlers: exitFocusHandlers, ringStyle: exitRingStyle } = useFocusRing();

  const [selectedStopId, setSelectedStopId] = useState<number | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  // Un aviso de una acción vale mientras la solicitud siga como estaba al mostrarlo.
  const [actionNotice, setActionNotice] = useState<{
    notice: StopRequestNotice;
    requestKey: string;
  } | null>(null);
  const [dismissedClosedId, setDismissedClosedId] = useState<number | null>(null);

  const [confirmUnlink, setConfirmUnlink] = useState(false);
  const [unlinking, setUnlinking] = useState(false);
  const [unlinkError, setUnlinkError] = useState<string | null>(null);

  // Cerrojo sincrónico y clave de idempotencia reutilizada solo en reintentos de red/5xx.
  const submittingRef = useRef(false);
  const cancellingRef = useRef(false);
  // Clave de idempotencia del último intento que falló por red: se reutiliza solo para el
  // mismo paradero en la misma vinculación.
  const attemptRef = useRef<{ stopId: number; key: string; linkId: number } | null>(null);

  const link = activeTrip.link;
  const trip = link?.trip ?? null;
  const lineDetail = activeTrip.lineDetail;

  const openRequest = useMemo(
    () => link?.requests.find((item) => item.status !== 'CLOSED') ?? null,
    [link?.requests],
  );
  // Si aparece una solicitud abierta (por ejemplo, la que creó un intento cuya respuesta se
  // perdió), la clave de ese intento ya cumplió su función.
  useEffect(() => {
    if (openRequest) attemptRef.current = null;
  }, [openRequest]);

  const showNotice = (notice: StopRequestNotice) => {
    setActionNotice({ notice, requestKey: requestKeyOf(getActiveTripSnapshot().link) });
  };

  const latestClosedRequest = useMemo(
    () => (!openRequest ? (link?.requests.find((item) => item.status === 'CLOSED') ?? null) : null),
    [link?.requests, openRequest],
  );

  const selectedStop = useMemo(() => {
    if (openRequest || selectedStopId === null || !link) return null;
    return link.stops.find((stop) => stop.stopId === selectedStopId) ?? null;
  }, [link, openRequest, selectedStopId]);

  const activeRoute = useMemo(() => {
    if (!lineDetail || !trip) return null;
    return (
      lineDetail.routes.find((route) => route.isActive && route.direction === trip.direction) ??
      lineDetail.routes.find((route) => route.isActive) ??
      null
    );
  }, [lineDetail, trip]);

  const polylines = useMemo<MapPolyline[]>(() => {
    if (!activeRoute) return [];
    const coords = routeToCoords(activeRoute);
    return coords.length >= 2
      ? [{ id: `trip-route-${activeRoute.id}`, coords, color: lineDetail?.color }]
      : [];
  }, [activeRoute, lineDetail?.color]);

  const highlightedStopId = openRequest ? openRequest.stopId : (selectedStop?.stopId ?? null);

  const markers = useMemo<MapMarker[]>(() => {
    if (!link || !trip) return [];
    const stopMarkers: MapMarker[] = link.stops.map((stop) => ({
      id: `stop-${stop.stopId}`,
      kind: 'stop',
      lat: stop.latitude,
      lng: stop.longitude,
      title: stop.name,
      subtitle: stop.code,
      label: stop.name,
      labelAlways: stop.stopId === highlightedStopId,
<<<<<<< HEAD
=======
      ...(stop.stopId === highlightedStopId ? { labelPriority: 2 } : {}),
>>>>>>> origin/front/pasajero
    }));

    if (!trip.position) return stopMarkers;

    const vehicleMarker: MapMarker = {
      id: `trip-vehicle-${trip.id}`,
      kind: 'vehicle',
      lat: trip.position.latitude,
      lng: trip.position.longitude,
      title: formatVehicleLabel(trip.vehicleIdentifier),
      subtitle: `Línea ${trip.line.code}`,
      color: lineDetail?.color,
      stale: trip.position.stale,
    };

    return [...stopMarkers, vehicleMarker];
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

  const handleSelectStop = (stopId: number) => {
    if (openRequest || submitting) return;
    if (attemptRef.current?.stopId !== stopId) {
      attemptRef.current = null;
    }
    setSelectedStopId(stopId);
    setActionNotice(null);
    if (latestClosedRequest) {
      setDismissedClosedId(latestClosedRequest.id);
    }
  };

  const handleMarkerPress = (marker: MapMarker) => {
    if (marker.kind !== 'stop' || openRequest || submitting) return;
    const id = Number(marker.id.replace(/^stop-/, ''));
    if (Number.isInteger(id) && id > 0) {
      handleSelectStop(id);
    }
  };

  const handleRequestStop = async () => {
    if (!link || !selectedStop || submittingRef.current) return;
    submittingRef.current = true;
    setSubmitting(true);
    setActionNotice(null);

    const stopId = selectedStop.stopId;
    const stopName = selectedStop.name;
    const linkId = link.id;
    const previous = attemptRef.current;
    const key =
      previous && previous.stopId === stopId && previous.linkId === linkId
        ? previous.key
        : newIdempotencyKey();
    attemptRef.current = { stopId, key, linkId };

    try {
      let response = await requestStop(linkId, { stopId }, key);
      // Esa clave ya había creado una solicitud que después se cerró: se pide una nueva.
      if (response.duplicated && response.request.status === 'CLOSED') {
        const retryKey = newIdempotencyKey();
        attemptRef.current = { stopId, key: retryKey, linkId };
        response = await requestStop(linkId, { stopId }, retryKey);
      }
      attemptRef.current = null;
      setSelectedStopId(null);
      setActionNotice(null);
      applyCreatedStopRequest(response.request);
    } catch (error) {
      if (isTransientRequestError(error)) {
        // Error de red o 5xx: se conserva la clave para reintentar el mismo intento.
        showNotice(describeStopRequestError(error, stopName));
      } else {
        attemptRef.current = null;
        if (
          isApiCode(error, 'STOP_ALREADY_PASSED') ||
          isApiCode(error, 'STOP_NOT_IN_ROUTE')
        ) {
          setSelectedStopId(null);
          showNotice(describeStopRequestError(error, stopName));
          void syncActiveLink(link.id);
        } else if (isApiCode(error, 'OPEN_REQUEST_EXISTS')) {
          setSelectedStopId(null);
          showNotice(describeStopRequestError(error, stopName));
          void syncActiveLink(link.id);
        } else if (
          isApiCode(error, 'TRIP_NOT_IN_PROGRESS') ||
          isApiCode(error, 'LINKAGE_CLOSED')
        ) {
          setSelectedStopId(null);
          void syncActiveLink(link.id);
        } else {
          showNotice(describeStopRequestError(error, stopName));
        }
      }
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  };

  const handleCancelRequest = async () => {
    if (!link || !openRequest || cancellingRef.current) return;
    cancellingRef.current = true;
    setCancelling(true);
    setActionNotice(null);

    try {
      const cancelled = await cancelStopRequest(link.id, openRequest.id);
      attemptRef.current = null;
      setDismissedClosedId(null);
      applyCancelledStopRequest(cancelled);
    } catch (error) {
      if (isApiCode(error, 'REQUEST_NOT_SENT') || isApiCode(error, 'REQUEST_NOT_FOUND')) {
        await syncActiveLink(link.id);
        if (isApiCode(error, 'REQUEST_NOT_SENT')) {
          showNotice(describeCancelRequestError(error));
        }
      } else {
        showNotice(describeCancelRequestError(error));
      }
    } finally {
      cancellingRef.current = false;
      setCancelling(false);
    }
  };

  const handleConfirmUnlink = async () => {
    if (unlinking) return;
    setUnlinking(true);
    setUnlinkError(null);

    try {
      await activeTrip.unlink();
      attemptRef.current = null;
      setSelectedStopId(null);
      setActionNotice(null);
      setDismissedClosedId(null);
      setConfirmUnlink(false);
    } catch (error) {
      setUnlinkError(describeUnlinkError(error));
    } finally {
      setUnlinking(false);
    }
  };

  if (activeTrip.phase === 'loading') {
    return (
      <View style={[styles.centerScreen, { backgroundColor: theme.background }]}>
        <ActivityIndicator
          size="large"
          color={theme.primary}
          accessibilityLabel="Cargando tu viaje"
        />
        <Text style={[Type.body, { color: theme.text }]}>Cargando tu viaje…</Text>
      </View>
    );
  }

  if (activeTrip.phase === 'error') {
    return (
      <View
        style={[
          styles.centerScreen,
          { backgroundColor: theme.background, paddingTop: insets.top + Spacing.four },
        ]}
      >
        <View style={styles.stateColumn}>
          <Banner
            variant="error"
            icon={BANNER_ICONS.error}
            title={activeTrip.loadError?.title ?? 'No pudimos cargar tu viaje.'}
            message={
              activeTrip.loadError?.message ??
              'Revisa tu conexión a internet e inténtalo de nuevo.'
            }
          />
          <Button label="Reintentar" onPress={activeTrip.reload} />
        </View>
      </View>
    );
  }

  if (activeTrip.phase === 'closed' && activeTrip.closedSummary) {
    const summary = activeTrip.closedSummary;
    const isCancelled = summary.endReason === 'TRIP_CANCELLED';
    const vehicleTitle = formatVehicleLabel(summary.trip.vehicleIdentifier);
    const req = summary.latestRequest;
    const reqStopName = req?.stop?.name ?? 'tu parada';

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
        <View style={styles.stateColumn}>
          <LineCode code={summary.trip.line.code} color={summary.lineDetail?.color ?? ''} />

          {isCancelled ? (
            <Banner
              variant="error"
              icon={BANNER_ICONS.error}
              title="El viaje se canceló"
              message={`${vehicleTitle} de la línea ${summary.trip.line.code} detuvo su recorrido antes de terminar.`}
            />
          ) : (
            <View style={styles.closedHeader}>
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

          <View style={styles.closedActions}>
            <Button
              label="Volver al mapa"
              onPress={() => {
                activeTrip.dismissClosed();
                router.replace('/home');
              }}
            />
            <Button
              variant="secondary"
              label="Subir a otro bus"
              onPress={() => {
                activeTrip.dismissClosed();
                router.push('/viaje/vincular');
              }}
            />
          </View>
        </View>
      </ScrollView>
    );
  }

  if (activeTrip.phase !== 'active' || !link || !trip) {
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
        <View style={styles.stateColumn}>
          <View
            aria-hidden
            style={[
              styles.emptyIconBox,
              { backgroundColor: theme.surface, borderColor: theme.border },
            ]}
          >
            <Bus size={30} color={theme.text} strokeWidth={2} aria-hidden />
          </View>
          <View style={styles.closedHeader}>
            <Text role="heading" aria-level={1} style={[Type.title, { color: theme.text }]}>
              Aún no vas en un bus
            </Text>
            <Text style={[Type.body, { color: theme.textSecondary }]}>
              Escanea el código QR al subir o escribe el código del bus para pedir tu parada y
              seguir el recorrido.
            </Text>
          </View>
          <Button
            label="Subir al bus"
            icon={ScanLine}
            onPress={() => router.push('/viaje/vincular')}
          />
        </View>
      </ScrollView>
    );
  }

  const staleNotice: StopRequestNotice | null =
    !confirmUnlink && trip.position?.stale && trip.position.at
      ? stopRequestCopy.stale(trip.position.at, activeTrip.signalTick)
      : null;

  let statusNotice: StopRequestNotice | null = null;
  if (actionNotice && actionNotice.requestKey === requestKeyOf(link)) {
    statusNotice = actionNotice.notice;
  } else if (openRequest) {
    const reqStopName =
      openRequest.stop?.name ??
      link.stops.find((s) => s.stopId === openRequest.stopId)?.name ??
      'tu parada';
    statusNotice =
      openRequest.status === 'NEXT'
        ? stopRequestCopy.next(reqStopName)
        : stopRequestCopy.sent(reqStopName);
  } else if (latestClosedRequest && latestClosedRequest.id !== dismissedClosedId) {
    const closedStopName = latestClosedRequest.stop?.name ?? 'tu parada';
    if (
      latestClosedRequest.closeReason === 'STOP_PASSED' ||
      latestClosedRequest.closeReason === 'UNREGISTERED_PASS'
    ) {
      statusNotice = stopRequestCopy.passed(closedStopName);
    } else if (latestClosedRequest.closeReason === 'CANCELLED_BY_PASSENGER') {
      statusNotice = stopRequestCopy.cancelled();
    }
  }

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

      <View
        style={[
          styles.tripHeader,
          { borderBottomColor: theme.border },
          isWide && { paddingTop: insets.top + Spacing.three },
        ]}
      >
        <LineCode code={trip.line.code} color={lineDetail?.color ?? ''} />
        <View style={styles.tripHeaderTexts}>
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
          onPress={() => {
            setUnlinkError(null);
            setConfirmUnlink(true);
          }}
          {...exitFocusHandlers}
          style={({ pressed }) => [
            styles.exitButton,
            { backgroundColor: theme.surface, borderColor: theme.border },
            pressed && styles.exitPressed,
            exitRingStyle,
          ]}
        >
          <LogOut size={18} color={theme.text} strokeWidth={2} aria-hidden />
          <Text style={[Type.bodyStrong, { color: theme.text }]}>Salir</Text>
        </Pressable>
      </View>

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
          onSelectStop={handleSelectStop}
        />
      </ScrollView>

      {showFooterAction ? (
        <View
          style={[
            styles.footerBar,
            {
              backgroundColor: theme.background,
              borderTopColor: theme.border,
              paddingBottom: Math.max(Spacing.three, insets.bottom),
            },
          ]}
        >
          {openRequest?.status === 'SENT' ? (
            <Button
              variant="secondary"
              label="Cancelar solicitud"
              loading={cancelling}
              loadingLabel="Cancelando…"
              onPress={() => void handleCancelRequest()}
            />
          ) : (
            <Button
              label={
                selectedStop
                  ? `Solicitar parada en ${selectedStop.name}`
                  : 'Solicitar parada'
              }
              icon={BellRing}
              disabled={!selectedStop}
              hint={!selectedStop ? 'Elige una parada para poder solicitarla.' : undefined}
              loading={submitting}
              loadingLabel="Enviando solicitud…"
              onPress={() => void handleRequestStop()}
            />
          )}
        </View>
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
  tripHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: Spacing.two + 4,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.two + 4,
    borderBottomWidth: Border.thin,
  },
  tripHeaderTexts: {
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
  stopsScroll: {
    flex: 1,
  },
  stopsContent: {
    padding: Spacing.three,
    gap: Spacing.three,
  },
  footerBar: {
    paddingHorizontal: Spacing.three,
    paddingTop: Spacing.two + 4,
    borderTopWidth: Border.thin,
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
  closedHeader: {
    gap: Spacing.two,
  },
  closedActions: {
    gap: Spacing.two,
  },
});

function requestKeyOf(link: LinkState | null): string {
  const open = link?.requests.find((item) => item.status !== 'CLOSED');
  return open ? `${open.id}:${open.status}` : 'none';
}
