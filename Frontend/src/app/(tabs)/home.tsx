import { useIsFocused, useRouter } from 'expo-router';
import { Bus, Route as RouteIcon, Star, User } from 'lucide-react-native';
import { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import MapView from '@/components/map/MapView';
import { DEFAULT_CENTER, type MapMarker, type MapPolyline } from '@/components/map/types';
import { useFavorites } from '@/components/network/use-favorites';
import { ActiveTripCard } from '@/components/passenger/ActiveTripCard';
import { useActiveTrip } from '@/components/passenger/use-active-trip';
import { Button, ConfirmDialog, MapFab } from '@/components/ui';
import { Border, Palette, Spacing } from '@/constants/theme';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { useTheme } from '@/hooks/use-theme';
import { ApiError } from '@/services/api';
import { getLineLive, type LiveVehicle } from '@/services/liveService';
import {
  getLine,
  getLines,
  getStops,
  routeToCoords,
  type LineDetail,
  type LineSummary,
  type Stop,
} from '@/services/networkService';
import { onRealtime, subscribeLine, unsubscribeLine } from '@/services/realtime';
import { useSession } from '@/services/session';

const NEARBY_STOPS_RADIUS_M = 3000;
const STALE_VEHICLE_TTL_MS = 10 * 60 * 1000;
const STALE_SWEEP_INTERVAL_MS = 60 * 1000;
// Mientras la pantalla está enfocada se vuelve a pedir la línea: el backend calcula qué buses están sin señal.
const LIVE_REFRESH_MS = 30 * 1000;

interface TrackedVehicle {
  tripId: number;
  lineId: number;
  vehicleIdentifier: string;
  latitude: number;
  longitude: number;
  updatedAt: number;
  // Sin señal según el backend; una posición fresca de tiempo real lo apaga.
  stale: boolean;
}

function parseUpdatedAtMs(at: string | null | undefined): number {
  if (at) {
    const parsed = Date.parse(at);
    if (!Number.isNaN(parsed)) return parsed;
  }
  return Date.now();
}

function getErrorMessage(error: unknown, fallback: string): string {
  if (error instanceof ApiError) return error.message;
  if (error instanceof Error && error.message) return error.message;
  return fallback;
}

export default function HomeScreen() {
  const router = useRouter();
  const colors = useTheme();
  const { status } = useSession();
  const focused = useIsFocused();
  const dark = useColorScheme() === 'dark';
  const favorites = useFavorites();
  const activeTrip = useActiveTrip();
  const [guestDialog, setGuestDialog] = useState(false);
  const [bottomPanelHeight, setBottomPanelHeight] = useState(220);
  const isGuest = status === 'guest';

  const [stops, setStops] = useState<Stop[]>([]);
  const [lines, setLines] = useState<LineSummary[]>([]);
  const [loadingNetwork, setLoadingNetwork] = useState(true);
  const [networkError, setNetworkError] = useState<string | null>(null);

  const [selectedLineId, setSelectedLineId] = useState<number | null>(null);
  const [vehicles, setVehicles] = useState<TrackedVehicle[]>([]);
  const [loadingLive, setLoadingLive] = useState(false);
  const [liveError, setLiveError] = useState<string | null>(null);
  const [lineDetail, setLineDetail] = useState<LineDetail | null>(null);
  const didAutoSelectRef = useRef(false);

  // Carga paraderos cercanos y catálogo de líneas al montar la pantalla.
  useEffect(() => {
    let active = true;

    async function loadNetwork() {
      const [stopsResult, linesResult] = await Promise.allSettled([
        getStops({ near: DEFAULT_CENTER, radiusM: NEARBY_STOPS_RADIUS_M }),
        getLines(),
      ]);

      if (!active) return;

      const errors: string[] = [];

      if (stopsResult.status === 'fulfilled') {
        setStops(stopsResult.value);
      } else {
        errors.push(
          getErrorMessage(stopsResult.reason, 'No se pudieron cargar los paraderos cercanos.'),
        );
      }

      if (linesResult.status === 'fulfilled') {
        const fetchedLines = linesResult.value;
        setLines(fetchedLines);

        if (!didAutoSelectRef.current && fetchedLines.length > 0) {
          didAutoSelectRef.current = true;
          const defaultLine =
            fetchedLines.find((line) => line.inServiceNow) ?? fetchedLines[0];
          setSelectedLineId(defaultLine.id);
          setVehicles([]);
          setLiveError(null);
          setLoadingLive(true);
        }
      } else {
        errors.push(getErrorMessage(linesResult.reason, 'No se pudieron cargar las líneas.'));
      }

      setNetworkError(errors.length > 0 ? Array.from(new Set(errors)).join(' ') : null);
      setLoadingNetwork(false);
    }

    void loadNetwork();

    return () => {
      active = false;
    };
  }, []);

  // Obtiene posiciones iniciales y escucha actualizaciones en vivo de la línea seleccionada.
  useEffect(() => {
    if (selectedLineId === null || !focused) return;

    let active = true;
    const lineId = selectedLineId;

    const offPosition = onRealtime('vehicle:position', (payload) => {
      if (!active || payload.lineId !== lineId) return;

      setVehicles((prev) => {
        const updated: TrackedVehicle = {
          tripId: payload.tripId,
          lineId: payload.lineId,
          vehicleIdentifier: payload.vehicleIdentifier || `Bus #${payload.tripId}`,
          latitude: payload.latitude,
          longitude: payload.longitude,
          updatedAt: parseUpdatedAtMs(payload.at),
          stale: false,
        };
        const index = prev.findIndex((item) => item.tripId === payload.tripId);
        if (index === -1) return [...prev, updated];
        const next = [...prev];
        next[index] = updated;
        return next;
      });
    });

    const offTripEnded = onRealtime('trip:ended', (payload) => {
      if (!active || payload.lineId !== lineId) return;

      setVehicles((prev) => {
        const next = prev.filter((item) => item.tripId !== payload.tripId);
        return next.length === prev.length ? prev : next;
      });
    });

    // Respaldo ante pérdida de eventos: oculta buses con más de 10 minutos sin señal (regla C43).
    const sweepTimer = setInterval(() => {
      if (!active) return;
      const now = Date.now();
      setVehicles((prev) => {
        const next = prev.filter((item) => now - item.updatedAt <= STALE_VEHICLE_TTL_MS);
        return next.length === prev.length ? prev : next;
      });
    }, STALE_SWEEP_INTERVAL_MS);

    void subscribeLine(lineId);

    async function loadLineLive() {
      const startedAt = Date.now();
      try {
        const response = await getLineLive(lineId);
        if (!active) return;

        const initial: TrackedVehicle[] = response.vehicles
          .filter(
            (vehicle): vehicle is LiveVehicle & { latitude: number; longitude: number } =>
              typeof vehicle.latitude === 'number' && typeof vehicle.longitude === 'number',
          )
          .map((vehicle) => ({
            tripId: vehicle.tripId,
            lineId: vehicle.line?.id ?? lineId,
            vehicleIdentifier: vehicle.vehicleIdentifier || `Bus #${vehicle.tripId}`,
            latitude: vehicle.latitude,
            longitude: vehicle.longitude,
            updatedAt: parseUpdatedAtMs(vehicle.at),
            stale: vehicle.stale || vehicle.signalLost,
          }));

        setVehicles((prev) => {
          const byTrip = new Map<number, TrackedVehicle>();
          for (const item of initial) {
            byTrip.set(item.tripId, item);
          }
          // Conserva posiciones en tiempo real recibidas mientras llegaba la respuesta.
          for (const item of prev) {
            const polled = byTrip.get(item.tripId);
            if (
              item.lineId === lineId &&
              !item.stale &&
              item.updatedAt >= startedAt &&
              (!polled || item.updatedAt > polled.updatedAt)
            ) {
              byTrip.set(item.tripId, item);
            }
          }
          return Array.from(byTrip.values());
        });
        setLiveError(null);
      } catch (error) {
        if (!active) return;
        setLiveError(getErrorMessage(error, 'No se pudieron obtener los buses en vivo.'));
      } finally {
        if (active) {
          setLoadingLive(false);
        }
      }
    }

    void loadLineLive();
    const refreshTimer = setInterval(() => void loadLineLive(), LIVE_REFRESH_MS);

    return () => {
      active = false;
      clearInterval(sweepTimer);
      clearInterval(refreshTimer);
      offPosition();
      offTripEnded();
      unsubscribeLine(lineId);
    };
  }, [selectedLineId, focused]);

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
    () => lines.find((line) => line.id === selectedLineId) ?? null,
    [lines, selectedLineId],
  );

  // Cambia la línea activa y limpia el estado previo fuera del efecto; tocar la elegida no hace nada.
  const handleSelectLine = (lineId: number) => {
    if (selectedLineId === lineId) return;

    setSelectedLineId(lineId);
    setLineDetail(null);
    setVehicles([]);
    setLiveError(null);
    setLoadingLive(true);
  };

  const handleHideBuses = () => {
    setSelectedLineId(null);
    setLineDetail(null);
    setVehicles([]);
    setLiveError(null);
    setLoadingLive(false);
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
      ...stops.filter((stop) => !openStopIds.has(stop.id)),
      ...Array.from(new Map(lineStops.map((stop) => [stop.id, stop])).values()),
    ];
    const stopMarkers: MapMarker[] = allStops.map((stop) => ({
      id: `stop-${stop.id}`,
      kind: 'stop',
      lat: stop.latitude,
      lng: stop.longitude,
      title: stop.name,
      subtitle: stop.code,
      label: stop.name,
      labelAlways: openStopIds.has(stop.id),
<<<<<<< HEAD
=======
      ...(favorites.hasStop(stop.id) ? { labelPriority: 1 } : {}),
>>>>>>> origin/front/pasajero
    }));

    if (selectedLineId === null) return stopMarkers;

    const lineSubtitle = selectedLine ? `Línea ${selectedLine.code}` : 'Bus en servicio';
    const lineColor = selectedLine?.color;

    const vehicleMarkers: MapMarker[] = vehicles.map((vehicle) => ({
      id: `vehicle-${vehicle.tripId}`,
      kind: 'vehicle',
      lat: vehicle.latitude,
      lng: vehicle.longitude,
      title: vehicle.vehicleIdentifier,
      subtitle: lineSubtitle,
      color: lineColor,
      stale: vehicle.stale,
    }));

    return [...stopMarkers, ...vehicleMarkers];
<<<<<<< HEAD
  }, [stops, vehicles, selectedLine, selectedLineId, openLine]);
=======
  }, [stops, vehicles, selectedLine, selectedLineId, openLine, favorites]);
>>>>>>> origin/front/pasajero

  const polylines = useMemo<MapPolyline[]>(
    () =>
      (openLine?.routes ?? [])
        .filter((route) => route.isActive)
        .map((route) => ({ id: `route-${route.id}`, coords: routeToCoords(route), color: openLine?.color }))
        .filter((line) => line.coords.length >= 2),
    [openLine],
  );

  const activeError = favorites.error ?? liveError ?? networkError;

  const stopsLegendTitle = loadingNetwork
    ? 'Cargando paraderos…'
    : `${stops.length} ${stops.length === 1 ? 'paradero cercano' : 'paraderos cercanos'}`;

  const busesLegendTitle = selectedLine
    ? loadingLive
      ? `Cargando línea ${selectedLine.code}…`
      : `${vehicles.length} ${vehicles.length === 1 ? 'bus' : 'buses'} en la línea ${selectedLine.code}${
          vehicles.some((vehicle) => vehicle.stale)
            ? `, ${vehicles.filter((vehicle) => vehicle.stale).length} sin señal`
            : ''
        }`
    : 'Elige una línea para ver sus buses';

  const busesLegendDescription = selectedLine
    ? 'Posición en tiempo real'
    : 'Selecciona un código arriba';

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: colors.background }]}>
      <MapView markers={markers} polylines={polylines} dark={dark} />

      <View
        style={[
          styles.header,
          {
            backgroundColor: colors.surface,
            borderColor: colors.border,
            shadowColor: Palette.ink,
          },
        ]}
      >
        <View>
          <Text style={[styles.brand, { color: colors.text }]}>VoyBus</Text>
          <Text style={[styles.subtitle, { color: colors.textSecondary }]}>Transporte en Antofagasta</Text>
        </View>

        <View style={styles.headerActions}>
          <View style={[styles.statusBadge, { backgroundColor: colors.background, borderColor: colors.border }]}>
            <Text style={[styles.statusText, { color: colors.text }]}>{isGuest ? 'Invitado' : 'Usuario'}</Text>
          </View>

          <Pressable
            style={[styles.profileButton, { backgroundColor: colors.background, borderColor: colors.border }]}
            onPress={() => router.push('/profile')}
            accessibilityRole="button"
            accessibilityLabel="Abrir mi perfil"
          >
            <User size={20} color={colors.text} strokeWidth={2} aria-hidden />
          </Pressable>
        </View>
      </View>

      {activeTrip.phase === 'active' && activeTrip.link?.trip ? (
        <View style={[styles.tripCardFloating, { bottom: bottomPanelHeight + Spacing.three }]}>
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
              style={[styles.hideBusesButton, { backgroundColor: colors.background, borderColor: colors.border }]}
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

        {loadingNetwork ? (
          <View style={styles.loadingRow}>
            <ActivityIndicator size="small" color={colors.primary} />
            <Text style={[styles.loadingText, { color: colors.text }]}>Cargando líneas disponibles…</Text>
          </View>
        ) : lines.length > 0 ? (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            style={styles.chipsScroll}
            contentContainerStyle={styles.chipsContent}
          >
            {lines.map((line) => {
              const isSelected = line.id === selectedLineId;
              const chipColor = line.color || colors.primary;

              return (
                <Pressable
                  key={line.id}
                  onPress={() => handleSelectLine(line.id)}
                  accessibilityRole="button"
                  accessibilityState={{ selected: isSelected }}
                  accessibilityLabel={`Línea ${line.code}`}
                  style={[
                    styles.lineChip,
                    isSelected
                      ? { backgroundColor: colors.primary, borderColor: colors.border }
                      : { backgroundColor: colors.background, borderColor: colors.border },
                  ]}
                >
                  <View style={[styles.chipDot, { backgroundColor: chipColor }]} />
                  <Text
                    style={[
                      styles.chipText,
                      { color: isSelected ? colors.onPrimary : colors.text },
                    ]}
                  >
                    {line.code}
                  </Text>
                </Pressable>
              );
            })}
            {status === 'user' ? (
              <Pressable
                onPress={() => router.push('/favoritos')}
                accessibilityRole="button"
                accessibilityLabel="Favoritos"
                style={[styles.lineChip, { backgroundColor: colors.background, borderColor: colors.border }]}
              >
                <Star size={16} color={colors.text} strokeWidth={2} aria-hidden />
                <Text style={[styles.chipText, { color: colors.text }]}>Favoritos</Text>
              </Pressable>
            ) : null}
          </ScrollView>
        ) : !networkError ? (
          <Text style={[styles.emptyLinesText, { color: colors.textSecondary }]}>No hay líneas disponibles en este momento.</Text>
        ) : null}

        {activeError ? (
          <View
            style={[
              styles.errorBanner,
              {
                backgroundColor: colors.noticeSurface,
                borderColor: colors.noticeBorder,
                borderLeftColor: colors.error,
              },
            ]}
          >
            <Text style={[styles.errorText, { color: colors.noticeText }]}>{activeError}</Text>
          </View>
        ) : null}

        <View style={styles.legend}>
          <View style={styles.legendItem}>
            <Bus size={22} color={colors.text} strokeWidth={2} aria-hidden />
            <View style={styles.legendTextBox}>
              <Text style={[styles.legendTitle, { color: colors.text }]}>{busesLegendTitle}</Text>
              <Text style={[styles.legendDescription, { color: colors.textSecondary }]}>{busesLegendDescription}</Text>
            </View>
          </View>

          <View style={styles.legendItem}>
            <View style={[styles.stopIcon, { backgroundColor: colors.text, borderColor: colors.border }]} />
            <View style={styles.legendTextBox}>
              <Text style={[styles.legendTitle, { color: colors.text }]}>{stopsLegendTitle}</Text>
              <Text style={[styles.legendDescription, { color: colors.textSecondary }]}>Radio de 3 km</Text>
            </View>
          </View>
        </View>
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
  header: {
    position: 'absolute',
    top: 12,
    left: 16,
    right: 16,
    zIndex: 1000,
    borderRadius: 16,
    borderWidth: 1,
    padding: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    elevation: 5,
    shadowOpacity: 0.12,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 3 },
  },
  brand: {
    fontSize: 21,
    fontWeight: 'bold',
  },
  subtitle: {
    fontSize: 12,
    marginTop: 3,
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
  },
  statusBadge: {
    borderWidth: 1,
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: 18,
  },
  statusText: {
    fontSize: 12,
    fontWeight: '600',
  },
  profileButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    borderWidth: 1,
    justifyContent: 'center',
    alignItems: 'center',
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
    fontSize: 18,
    fontWeight: 'bold',
  },
  panelSubtitle: {
    fontSize: 12,
    marginTop: 4,
  },
  hideBusesButton: {
    borderWidth: 1,
    borderRadius: 16,
    paddingHorizontal: 11,
    paddingVertical: 7,
  },
  hideBusesText: {
    fontSize: 12,
    fontWeight: '600',
  },
  lineActions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 12,
  },
  loadingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 12,
  },
  loadingText: {
    fontSize: 12,
  },
  chipsScroll: {
    marginTop: 12,
  },
  chipsContent: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingRight: 4,
  },
  lineChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderWidth: 1.5,
    borderRadius: 18,
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  chipDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
  },
  chipText: {
    fontSize: 13,
    fontWeight: '700',
  },
  emptyLinesText: {
    fontSize: 12,
    marginTop: 12,
  },
  errorBanner: {
    marginTop: 12,
    borderWidth: 1,
    borderLeftWidth: 4,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  errorText: {
    fontSize: 12,
    lineHeight: 17,
  },
  legend: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 16,
    gap: 12,
  },
  legendItem: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
  },
  legendTextBox: {
    flex: 1,
  },
  // Mismo aspecto que el paradero del mapa (punto oscuro con borde).
  stopIcon: {
    width: 14,
    height: 14,
    borderRadius: 7,
    borderWidth: 2,
    marginHorizontal: 5,
  },
  legendTitle: {
    fontSize: 13,
    fontWeight: 'bold',
  },
  legendDescription: {
    fontSize: 11,
    marginTop: 3,
  },
});
