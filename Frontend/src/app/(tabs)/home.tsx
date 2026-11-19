import { useRouter } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import MapView from '@/components/map/MapView';
import { DEFAULT_CENTER, type MapMarker } from '@/components/map/types';
import { ApiError } from '@/services/api';
import { getLineLive, type LiveVehicle } from '@/services/liveService';
import { getLines, getStops, type LineSummary, type Stop } from '@/services/networkService';
import { onRealtime, subscribeLine, unsubscribeLine } from '@/services/realtime';
import { useSession } from '@/services/session';

const NEARBY_STOPS_RADIUS_M = 3000;
const STALE_VEHICLE_TTL_MS = 10 * 60 * 1000;
const STALE_SWEEP_INTERVAL_MS = 60 * 1000;

interface TrackedVehicle {
  tripId: number;
  lineId: number;
  vehicleIdentifier: string;
  latitude: number;
  longitude: number;
  updatedAt: number;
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
  const { status } = useSession();
  const isGuest = status === 'guest';

  const [stops, setStops] = useState<Stop[]>([]);
  const [lines, setLines] = useState<LineSummary[]>([]);
  const [loadingNetwork, setLoadingNetwork] = useState(true);
  const [networkError, setNetworkError] = useState<string | null>(null);

  const [selectedLineId, setSelectedLineId] = useState<number | null>(null);
  const [vehicles, setVehicles] = useState<TrackedVehicle[]>([]);
  const [loadingLive, setLoadingLive] = useState(false);
  const [liveError, setLiveError] = useState<string | null>(null);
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
    if (selectedLineId === null) return;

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
          }));

        setVehicles((prev) => {
          const byTrip = new Map<number, TrackedVehicle>();
          for (const item of initial) {
            byTrip.set(item.tripId, item);
          }
          // Conserva posiciones en tiempo real recibidas mientras llegaba la respuesta inicial.
          for (const item of prev) {
            if (item.lineId === lineId) {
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

    return () => {
      active = false;
      clearInterval(sweepTimer);
      offPosition();
      offTripEnded();
      unsubscribeLine(lineId);
    };
  }, [selectedLineId]);

  const selectedLine = useMemo(
    () => lines.find((line) => line.id === selectedLineId) ?? null,
    [lines, selectedLineId],
  );

  // Cambia la línea activa y limpia el estado previo fuera del efecto; tocar la elegida no hace nada.
  const handleSelectLine = (lineId: number) => {
    if (selectedLineId === lineId) return;

    setSelectedLineId(lineId);
    setVehicles([]);
    setLiveError(null);
    setLoadingLive(true);
  };

  const handleHideBuses = () => {
    setSelectedLineId(null);
    setVehicles([]);
    setLiveError(null);
    setLoadingLive(false);
  };

  // Combina paraderos cercanos y buses de la línea elegida para el mapa.
  const markers = useMemo<MapMarker[]>(() => {
    const stopMarkers: MapMarker[] = stops.map((stop) => ({
      id: `stop-${stop.id}`,
      kind: 'stop',
      lat: stop.latitude,
      lng: stop.longitude,
      title: stop.name,
      subtitle: stop.code,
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
    }));

    return [...stopMarkers, ...vehicleMarkers];
  }, [stops, vehicles, selectedLine, selectedLineId]);

  const activeError = liveError ?? networkError;

  const stopsLegendTitle = loadingNetwork
    ? 'Cargando paraderos…'
    : `${stops.length} ${stops.length === 1 ? 'paradero cercano' : 'paraderos cercanos'}`;

  const busesLegendTitle = selectedLine
    ? loadingLive
      ? `Cargando línea ${selectedLine.code}…`
      : `${vehicles.length} ${vehicles.length === 1 ? 'bus' : 'buses'} en la línea ${selectedLine.code}`
    : 'Elige una línea para ver sus buses';

  const busesLegendDescription = selectedLine
    ? 'Posición en tiempo real'
    : 'Selecciona un código arriba';

  return (
    <SafeAreaView style={styles.screen}>
      <MapView markers={markers} />

      <View style={styles.header}>
        <View>
          <Text style={styles.brand}>BuPPaP</Text>
          <Text style={styles.subtitle}>Transporte en Antofagasta</Text>
        </View>

        <View style={styles.headerActions}>
          <View style={styles.statusBadge}>
            <Text style={styles.statusText}>{isGuest ? 'Invitado' : 'Usuario'}</Text>
          </View>

          <Pressable
            style={styles.profileButton}
            onPress={() => router.push('/profile')}
            accessibilityRole="button"
            accessibilityLabel="Abrir mi perfil"
          >
            <Text style={styles.profileIcon}>👤</Text>
          </Pressable>
        </View>
      </View>

      <View style={styles.bottomPanel}>
        <View style={styles.panelHandle} />

        <View style={styles.panelHeader}>
          <View style={styles.panelHeaderText}>
            <Text style={styles.panelTitle}>Transporte en el mapa</Text>
            <Text style={styles.panelSubtitle}>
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
              style={styles.hideBusesButton}
            >
              <Text style={styles.hideBusesText}>Ocultar buses</Text>
            </Pressable>
          ) : null}
        </View>

        {loadingNetwork ? (
          <View style={styles.loadingRow}>
            <ActivityIndicator size="small" color="#496F5B" />
            <Text style={styles.loadingText}>Cargando líneas disponibles…</Text>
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
              const chipColor = line.color || '#496F5B';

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
                      ? { backgroundColor: chipColor, borderColor: chipColor }
                      : { borderColor: chipColor },
                  ]}
                >
                  <View
                    style={[
                      styles.chipDot,
                      { backgroundColor: isSelected ? '#FFFFFF' : chipColor },
                    ]}
                  />
                  <Text style={[styles.chipText, isSelected && styles.chipTextSelected]}>
                    {line.code}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>
        ) : !networkError ? (
          <Text style={styles.emptyLinesText}>No hay líneas disponibles en este momento.</Text>
        ) : null}

        {activeError ? (
          <View style={styles.errorBanner}>
            <Text style={styles.errorText}>{activeError}</Text>
          </View>
        ) : null}

        <View style={styles.legend}>
          <View style={styles.legendItem}>
            <Text style={styles.busIcon}>🚌</Text>
            <View style={styles.legendTextBox}>
              <Text style={styles.legendTitle}>{busesLegendTitle}</Text>
              <Text style={styles.legendDescription}>{busesLegendDescription}</Text>
            </View>
          </View>

          <View style={styles.legendItem}>
            <View style={styles.stopIcon} />
            <View style={styles.legendTextBox}>
              <Text style={styles.legendTitle}>{stopsLegendTitle}</Text>
              <Text style={styles.legendDescription}>Radio de 3 km</Text>
            </View>
          </View>
        </View>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: '#F2F5F0',
  },
  header: {
    position: 'absolute',
    top: 12,
    left: 16,
    right: 16,
    zIndex: 1000,
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#B7CBD3',
    padding: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    elevation: 5,
    shadowColor: '#000',
    shadowOpacity: 0.12,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 3 },
  },
  brand: {
    fontSize: 21,
    fontWeight: 'bold',
    color: '#3F464D',
  },
  subtitle: {
    fontSize: 12,
    color: '#718087',
    marginTop: 3,
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
  },
  statusBadge: {
    backgroundColor: '#F2F5F0',
    borderWidth: 1,
    borderColor: '#B7CBD3',
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: 18,
  },
  statusText: {
    color: '#3F464D',
    fontSize: 12,
    fontWeight: '600',
  },
  profileButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: '#F2F5F0',
    borderWidth: 1,
    borderColor: '#B7CBD3',
    justifyContent: 'center',
    alignItems: 'center',
  },
  profileIcon: {
    fontSize: 21,
  },
  bottomPanel: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    zIndex: 1000,
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    borderWidth: 1,
    borderColor: '#B7CBD3',
    paddingHorizontal: 22,
    paddingTop: 10,
    paddingBottom: 18,
    elevation: 8,
    shadowColor: '#000',
    shadowOpacity: 0.12,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: -3 },
  },
  panelHandle: {
    width: 38,
    height: 4,
    borderRadius: 4,
    backgroundColor: '#B7CBD3',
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
    color: '#3F464D',
    fontSize: 18,
    fontWeight: 'bold',
  },
  panelSubtitle: {
    color: '#718087',
    fontSize: 12,
    marginTop: 4,
  },
  hideBusesButton: {
    backgroundColor: '#F2F5F0',
    borderWidth: 1,
    borderColor: '#B7CBD3',
    borderRadius: 16,
    paddingHorizontal: 11,
    paddingVertical: 7,
  },
  hideBusesText: {
    color: '#3F464D',
    fontSize: 12,
    fontWeight: '600',
  },
  loadingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 12,
  },
  loadingText: {
    color: '#3F464D',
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
    backgroundColor: '#F2F5F0',
    borderWidth: 1.5,
    borderRadius: 18,
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  chipDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  chipText: {
    color: '#3F464D',
    fontSize: 13,
    fontWeight: '700',
  },
  chipTextSelected: {
    color: '#FFFFFF',
  },
  emptyLinesText: {
    color: '#718087',
    fontSize: 12,
    marginTop: 12,
  },
  errorBanner: {
    marginTop: 12,
    backgroundColor: '#FDECEC',
    borderWidth: 1,
    borderColor: '#E5A3A3',
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  errorText: {
    color: '#8C2D2D',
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
  busIcon: {
    fontSize: 24,
  },
  // Mismo aspecto que el paradero del mapa (punto celeste con borde oscuro).
  stopIcon: {
    width: 14,
    height: 14,
    borderRadius: 7,
    backgroundColor: '#B7CBD3',
    borderWidth: 2,
    borderColor: '#3F464D',
    marginHorizontal: 5,
  },
  legendTitle: {
    color: '#3F464D',
    fontSize: 13,
    fontWeight: 'bold',
  },
  legendDescription: {
    color: '#718087',
    fontSize: 11,
    marginTop: 3,
  },
});
