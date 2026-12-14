import { useRouter } from 'expo-router';
import { Route as RouteIcon, Star } from 'lucide-react-native';
import { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { MapHeader } from '@/components/map/MapHeader';
import { MapLegend } from '@/components/map/MapLegend';
import MapView from '@/components/map/MapView';
import { routePolyline, stopMarker, vehicleMarker } from '@/components/map/markers';
import type { MapMarker, MapPolyline } from '@/components/map/types';
import { errorMessage } from '@/components/network/errors';
import { LineChips } from '@/components/network/LineChips';
import { useFavorites } from '@/components/network/use-favorites';
import { useLineLive } from '@/components/network/use-line-live';
import { useNearbyNetwork } from '@/components/network/use-nearby-network';
import { ActiveTripCard } from '@/components/passenger/ActiveTripCard';
import { Banner, BANNER_ICONS, Button, ConfirmDialog, MapFab } from '@/components/ui';
import { Border, Palette, Radius, Spacing, Touch, Type } from '@/constants/theme';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { useKeyboardFocusRing } from '@/hooks/use-keyboard-focus-ring';
import { useTheme } from '@/hooks/use-theme';
import { useActiveTrip } from '@/services/activeTrip';
import { getLine, type LineDetail, type Stop } from '@/services/networkService';
import { useSession } from '@/services/session';

export default function HomeScreen() {
  const router = useRouter();
  const colors = useTheme();
  const { status } = useSession();
  const dark = useColorScheme() === 'dark';
  const favorites = useFavorites();
  const activeTrip = useActiveTrip();
  const network = useNearbyNetwork();
  const hideFocus = useKeyboardFocusRing();
  const [guestDialog, setGuestDialog] = useState(false);
  const [bottomPanelHeight, setBottomPanelHeight] = useState(220);
  const [tripCardHeight, setTripCardHeight] = useState(0);
  const isGuest = status === 'guest';

  // undefined: la persona aún no elige y se muestra la línea propuesta; null: ocultó los buses.
  const [chosenLineId, setChosenLineId] = useState<number | null | undefined>(undefined);
  const selectedLineId = chosenLineId === undefined ? network.defaultLineId : chosenLineId;
  const live = useLineLive(selectedLineId, 'Bus #');
  const [lineDetail, setLineDetail] = useState<LineDetail | null>(null);

  // Paraderos y trazo de la línea elegida; si falla, el mapa sigue como antes.
  useEffect(() => {
    if (selectedLineId === null) return;
    let active = true;
    getLine(selectedLineId)
      .then((detail) => {
        if (active) setLineDetail(detail);
      })
      .catch(() => {
        if (active) setLineDetail(null);
      });
    return () => {
      active = false;
    };
  }, [selectedLineId]);

  const openLine = lineDetail && lineDetail.id === selectedLineId ? lineDetail : null;

  const selectedLine = useMemo(
    () => network.lines.find((line) => line.id === selectedLineId) ?? null,
    [network.lines, selectedLineId],
  );

  // Tocar la línea ya elegida no hace nada.
  const handleSelectLine = (lineId: number) => {
    if (selectedLineId === lineId) return;
    setChosenLineId(lineId);
    setLineDetail(null);
  };

  const handleHideBuses = () => {
    setChosenLineId(null);
    setLineDetail(null);
  };

  // Combina paraderos cercanos y buses de la línea elegida para el mapa.
  const markers = useMemo<MapMarker[]>(() => {
    // Los paraderos de la línea abierta llevan el nombre siempre visible; el resto, desde el zoom 15.
    const openStopIds = new Set(
      (openLine?.routes ?? []).flatMap((route) =>
        route.stops.flatMap((entry) => (entry.stop ? [entry.stop.id] : [])),
      ),
    );
    const lineStops: Stop[] = (openLine?.routes ?? []).flatMap((route) =>
      route.stops.flatMap((entry) => (entry.stop ? [entry.stop] : [])),
    );
    const allStops = [
      ...network.stops.filter((stop) => !openStopIds.has(stop.id)),
      ...Array.from(new Map(lineStops.map((stop) => [stop.id, stop])).values()),
    ];
    const stopMarkers = allStops.map((stop) =>
      stopMarker(stop, openStopIds.has(stop.id), favorites.hasStop(stop.id) ? 1 : undefined),
    );

    if (selectedLineId === null) return stopMarkers;

    const lineSubtitle = selectedLine ? `Línea ${selectedLine.code}` : 'Bus en servicio';
    const lineColor = selectedLine?.color;

    const vehicleMarkers = live.buses.map((bus) =>
      vehicleMarker(`vehicle-${bus.tripId}`, bus, bus.vehicleIdentifier, lineSubtitle, lineColor),
    );

    return [...stopMarkers, ...vehicleMarkers];
  }, [network.stops, live.buses, selectedLine, selectedLineId, openLine, favorites]);

  const polylines = useMemo<MapPolyline[]>(
    () =>
      (openLine?.routes ?? [])
        .filter((route) => route.isActive)
        .flatMap((route) => routePolyline(`route-${route.id}`, route, openLine?.color)),
    [openLine],
  );

  const liveError = live.failed ? errorMessage(live.error, 'No se pudieron obtener los buses en vivo.') : null;
  const activeError = favorites.error ?? liveError ?? network.error;

  // El zoom del mapa queda sobre el panel inferior y sobre lo que flota encima (tarjeta del viaje o botón «Subir al bus»).
  const showTripCard = activeTrip.phase === 'active' && activeTrip.link?.trip;
  const showFab = activeTrip.phase === 'idle' || activeTrip.phase === 'closed';
  const floatingHeight = showTripCard ? tripCardHeight : showFab ? Touch.fab : 0;
  const mapBottomInset =
    bottomPanelHeight + Spacing.three + (floatingHeight > 0 ? floatingHeight + Spacing.two : 0);

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: colors.background }]}>
      <MapView markers={markers} polylines={polylines} dark={dark} bottomInset={mapBottomInset} />

      <MapHeader isGuest={isGuest} onOpenProfile={() => router.push('/profile')} />

      {activeTrip.phase === 'active' && activeTrip.link?.trip ? (
        <View
          onLayout={(event) => setTripCardHeight(event.nativeEvent.layout.height)}
          style={[styles.tripCardFloating, { bottom: bottomPanelHeight + Spacing.three }]}
        >
          <ActiveTripCard
            trip={activeTrip.link.trip}
            lineColor={activeTrip.lineDetail?.color ?? ''}
            requests={activeTrip.link.requests}
            onPress={() => router.push('/viaje')}
          />
        </View>
      ) : activeTrip.phase === 'idle' || activeTrip.phase === 'closed' ? (
        // Mientras el viaje carga o falló al cargar no se ofrece subir a otro bus.
        <MapFab
          onPress={() => router.push('/viaje/vincular')}
          style={[
            styles.mapFabFloating,
            {
              bottom: bottomPanelHeight + Spacing.three,
              borderWidth: Border.strong,
              borderColor: colors.onPrimary,
            },
          ]}
        />
      ) : null}

      <View
        onLayout={(event) => setBottomPanelHeight(event.nativeEvent.layout.height)}
        style={[
          styles.bottomPanel,
          {
            backgroundColor: colors.surface,
            borderColor: colors.border,
            shadowColor: Palette.ink,
          },
        ]}
      >
        <View style={[styles.panelHandle, { backgroundColor: colors.border }]} />

        <View style={styles.panelHeader}>
          <View style={styles.panelHeaderText}>
            <Text style={[styles.panelTitle, { color: colors.text }]}>Transporte en el mapa</Text>
            <Text style={[styles.panelSubtitle, { color: colors.textSecondary }]}>
              {selectedLine
                ? `Antofagasta · Línea ${selectedLine.code}`
                : 'Antofagasta · Red en vivo'}
            </Text>
          </View>

          {selectedLineId !== null ? (
            <Pressable
              onPress={handleHideBuses}
              accessibilityRole="button"
              accessibilityLabel="Ocultar buses"
              {...hideFocus.handlers}
              style={[
                styles.hideBusesButton,
                { backgroundColor: colors.background, borderColor: colors.border },
                hideFocus.ringStyle,
              ]}
            >
              <Text style={[styles.hideBusesText, { color: colors.text }]}>Ocultar buses</Text>
            </Pressable>
          ) : null}
        </View>

        {selectedLine ? (
          <View style={styles.lineActions}>
            <Button
              label="Ver recorrido"
              icon={RouteIcon}
              fullWidth={false}
              onPress={() =>
                router.push({ pathname: '/linea/[id]', params: { id: String(selectedLine.id) } })
              }
            />
            <Button
              label={favorites.hasLine(selectedLine.id) ? 'Guardada' : 'Guardar'}
              icon={Star}
              variant="secondary"
              fullWidth={false}
              onPress={() =>
                favorites.isUser ? void favorites.toggleLine(selectedLine.id) : setGuestDialog(true)
              }
            />
          </View>
        ) : null}

        {network.loading ? (
          <View style={styles.loadingRow}>
            <ActivityIndicator size="small" color={colors.primary} />
            <Text style={[styles.loadingText, { color: colors.text }]}>Cargando líneas disponibles…</Text>
          </View>
        ) : network.lines.length > 0 ? (
          <LineChips
            lines={network.lines}
            selectedLineId={selectedLineId}
            onSelect={handleSelectLine}
            onOpenFavorites={status === 'user' ? () => router.push('/favoritos') : undefined}
          />
        ) : !network.error ? (
          <Text style={[styles.emptyLinesText, { color: colors.textSecondary }]}>No hay líneas disponibles en este momento.</Text>
        ) : null}

        {activeError ? (
          <Banner variant="error" icon={BANNER_ICONS.error} title={activeError} style={styles.errorBanner} />
        ) : null}

        <MapLegend
          lineCode={selectedLine?.code ?? null}
          loadingLine={live.loading}
          busCount={live.buses.length}
          staleCount={live.buses.filter((bus) => bus.stale).length}
          stopCount={network.stops.length}
          loadingStops={network.loading}
        />
      </View>

      <ConfirmDialog
        visible={guestDialog}
        icon={Star}
        title="Los favoritos necesitan cuenta"
        message="Crea una cuenta o inicia sesión para guardar líneas y paraderos."
        confirmLabel="Iniciar sesión"
        cancelLabel="Ahora no"
        onConfirm={() => {
          setGuestDialog(false);
          router.push('/login');
        }}
        onCancel={() => setGuestDialog(false)}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
  },
  mapFabFloating: {
    position: 'absolute',
    right: Spacing.three,
    zIndex: 1000,
  },
  tripCardFloating: {
    position: 'absolute',
    left: Spacing.three,
    right: Spacing.three,
    zIndex: 1000,
  },
  bottomPanel: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    zIndex: 1000,
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    borderWidth: 1,
    paddingHorizontal: 22,
    paddingTop: 10,
    paddingBottom: 18,
    elevation: 8,
    shadowOpacity: 0.12,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: -3 },
  },
  panelHandle: {
    width: 38,
    height: 4,
    borderRadius: 4,
    alignSelf: 'center',
    marginBottom: 13,
  },
  panelHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  panelHeaderText: {
    flex: 1,
  },
  panelTitle: {
    fontSize: Type.heading.fontSize,
    fontWeight: 'bold',
  },
  panelSubtitle: {
    fontSize: Type.caption.fontSize,
    marginTop: Spacing.one,
  },
  hideBusesButton: {
    borderWidth: 1,
    borderRadius: Radius.lg,
    paddingHorizontal: 11,
    paddingVertical: 7,
  },
  hideBusesText: {
    fontSize: Type.caption.fontSize,
    fontWeight: '600',
  },
  lineActions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.two,
    marginTop: 12,
  },
  loadingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    marginTop: 12,
  },
  loadingText: {
    fontSize: Type.caption.fontSize,
  },
  emptyLinesText: {
    fontSize: Type.caption.fontSize,
    marginTop: 12,
  },
  errorBanner: {
    marginTop: 12,
  },
});
