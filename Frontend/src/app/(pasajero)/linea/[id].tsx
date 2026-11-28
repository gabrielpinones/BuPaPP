import { Redirect, useLocalSearchParams, useRouter } from 'expo-router';
import { CircleAlert, Star } from 'lucide-react-native';
import { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';

import MapView from '@/components/map/MapView';
import type { MapMarker, MapPolyline } from '@/components/map/types';
import { DirectionTabs } from '@/components/network/DirectionTabs';
import { FavoriteButton } from '@/components/network/FavoriteButton';
import { LineCode } from '@/components/network/LineCode';
import { LineStatus } from '@/components/network/LineStatus';
import { MapSheet } from '@/components/network/MapSheet';
import { formatSchedules } from '@/components/network/schedule';
import { StopTimeline } from '@/components/network/StopTimeline';
import { isNotFound, messageFor } from '@/components/network/errors';
import { useFavorites } from '@/components/network/use-favorites';
import { useLineLive } from '@/components/network/use-line-live';
import { Banner, BANNER_ICONS, Button, ConfirmDialog } from '@/components/ui';
import { Spacing, Type } from '@/constants/theme';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { useTheme } from '@/hooks/use-theme';
import { getLine, routeToCoords, type LineDetail, type RouteDirection } from '@/services/networkService';

function formatResume(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleDateString('es-CL', { day: 'numeric', month: 'long' });
}

export default function LineDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const lineId = Number(id);
  const router = useRouter();
  const theme = useTheme();
  const dark = useColorScheme() === 'dark';
  const favorites = useFavorites();

  const [line, setLine] = useState<LineDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<{ message: string; notFound: boolean } | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [direction, setDirection] = useState<RouteDirection | null>(null);
  const [guestDialog, setGuestDialog] = useState(false);

  const validId = Number.isInteger(lineId) && lineId > 0;
  const live = useLineLive(validId && line ? lineId : null);

  useEffect(() => {
    if (!validId) return;
    let active = true;
    getLine(lineId)
      .then((data) => {
        if (!active) return;
        setLine(data);
        setError(null);
        const activeRoutes = data.routes.filter((route) => route.isActive);
        const first = activeRoutes.find((route) => route.direction === 'OUTBOUND') ?? activeRoutes[0];
        setDirection(first?.direction ?? null);
      })
      .catch((e) => {
        if (active) setError({ message: messageFor(e, 'línea'), notFound: isNotFound(e) });
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [lineId, validId, attempt]);

  // Ida primero y Vuelta después, sin importar el orden que traiga la API.
  const routes = useMemo(
    () =>
      (line?.routes.filter((route) => route.isActive) ?? []).toSorted((a, b) =>
        a.direction === b.direction ? 0 : a.direction === 'OUTBOUND' ? -1 : 1,
      ),
    [line],
  );
  const route = routes.find((item) => item.direction === direction) ?? routes[0] ?? null;
  const directions = routes.map((item) => item.direction);

  const polylines = useMemo<MapPolyline[]>(() => {
    if (!route || !line) return [];
    const coords = routeToCoords(route);
    return coords.length >= 2 ? [{ id: `route-${route.id}`, coords, color: line.color }] : [];
  }, [route, line]);

  const buses = useMemo(
    () => live.buses.filter((bus) => bus.direction === null || bus.direction === route?.direction),
    [live.buses, route],
  );

  const markers = useMemo<MapMarker[]>(() => {
    if (!route || !line) return [];
    const stopMarkers: MapMarker[] = route.stops.flatMap((entry) =>
      entry.stop
        ? [
            {
              id: `stop-${entry.stop.id}`,
              kind: 'stop' as const,
              lat: entry.stop.latitude,
              lng: entry.stop.longitude,
              title: entry.stop.name,
              subtitle: entry.stop.code,
              label: entry.stop.name,
              labelAlways: true,
            },
          ]
        : [],
    );
    const busMarkers: MapMarker[] = buses.map((bus) => ({
      id: `bus-${bus.tripId}`,
      kind: 'vehicle',
      lat: bus.latitude,
      lng: bus.longitude,
      title: bus.vehicleIdentifier,
      subtitle: `Línea ${line.code}`,
      color: line.color,
      stale: bus.stale,
    }));
    return [...stopMarkers, ...busMarkers];
  }, [route, line, buses]);

  const timelineStops = useMemo(
    () =>
      route
        ? route.stops
            .toSorted((a, b) => a.stopOrder - b.stopOrder)
            .flatMap((entry) =>
              entry.stop ? [{ id: entry.stop.id, code: entry.stop.code, name: entry.stop.name }] : [],
            )
        : [],
    [route],
  );

  const goBack = () => {
    if (router.canGoBack()) router.back();
    else router.replace('/');
  };

  if (!validId) return <Redirect href="/explore" />;

  const map = (
    <MapView
      markers={markers}
      polylines={polylines}
      fitToPolylines
      dark={dark}
      center={timelineStops.length > 0 && route?.stops[0]?.stop ? { lat: route.stops[0].stop.latitude, lng: route.stops[0].stop.longitude } : undefined}
    />
  );

  if (loading || error || !line) {
    return (
      <MapSheet map={<View style={[styles.fill, { backgroundColor: theme.surface }]} />} onBack={goBack}>
        {loading ? (
          <View role="progressbar" accessibilityLabel="Cargando la línea" style={styles.center}>
            <ActivityIndicator size="large" color={theme.primary} />
            <Text style={[Type.body, { color: theme.text }]}>Cargando la línea…</Text>
          </View>
        ) : (
          <View style={styles.center}>
            <Banner
              variant="error"
              icon={CircleAlert}
              title={error?.notFound ? 'No encontramos la línea' : 'No se pudo cargar la línea'}
              message={error?.message}
            />
            {error?.notFound ? (
              <Button label="Ver las líneas" onPress={() => router.replace('/explore')} />
            ) : (
              <Button
                label="Reintentar"
                onPress={() => {
                  setLoading(true);
                  setAttempt((n) => n + 1);
                }}
              />
            )}
          </View>
        )}
      </MapSheet>
    );
  }

  const schedules = route ? formatSchedules(route.schedules) : [];
  const staleCount = buses.filter((bus) => bus.stale).length;
  const liveCount = buses.length - staleCount;
  const liveText =
    buses.length === 0
      ? 'Sin buses en vivo ahora'
      : `${liveCount === 1 ? '1 bus en vivo' : `${liveCount} buses en vivo`}${staleCount > 0 ? `, ${staleCount} sin señal` : ''}`;
  const resume = line.expectedResumeAt ? formatResume(line.expectedResumeAt) : '';

  return (
    <MapSheet map={map} onBack={goBack}>
      <View style={styles.titleRow}>
        <LineCode code={line.code} color={line.color} />
        <Text role="heading" aria-level={1} style={[Type.heading, styles.title, { color: theme.text }]}>
          {line.name}
        </Text>
        <FavoriteButton
          active={favorites.hasLine(line.id)}
          subject={`la línea ${line.code}`}
          busy={favorites.busy}
          onPress={() => (favorites.isUser ? void favorites.toggleLine(line.id) : setGuestDialog(true))}
        />
      </View>

      <View style={styles.statusRow}>
        <LineStatus status={line.status} inServiceNow={line.inServiceNow} />
        <Text style={[Type.body, { color: theme.textSecondary }]}>{liveText}</Text>
      </View>

      {line.status === 'SUSPENDED' ? (
        <Banner
          variant="error"
          icon={BANNER_ICONS.error}
          title="Línea suspendida"
          message={
            [
              line.statusReason ? line.statusReason.replace(/\.?$/, '.') : null,
              resume ? `Se espera que vuelva el ${resume}.` : null,
            ]
              .filter(Boolean)
              .join(' ') || undefined
          }
        />
      ) : null}

      {favorites.error ? (
        <Banner variant="error" icon={BANNER_ICONS.error} title="No se guardó el favorito" message={favorites.error} />
      ) : null}

      {live.failed ? (
        <Text style={[Type.caption, { color: theme.textSecondary }]}>
          No pudimos traer los buses en vivo. El recorrido sigue disponible.
        </Text>
      ) : null}

      <View style={styles.schedules}>
        <Text role="heading" aria-level={2} style={[Type.label, { color: theme.textSecondary }]}>
          Horarios
        </Text>
        {schedules.length > 0 ? (
          schedules.map((text) => (
            <Text key={text} style={[Type.body, { color: theme.text }]}>
              {text}
            </Text>
          ))
        ) : (
          <Text style={[Type.body, { color: theme.text }]}>Esta línea no tiene horarios cargados.</Text>
        )}
      </View>

      {directions.length > 1 && direction ? (
        <DirectionTabs directions={directions} value={direction} onChange={setDirection} />
      ) : null}

      <Text role="heading" aria-level={2} style={[Type.label, { color: theme.textSecondary }]}>
        Paraderos
      </Text>
      <StopTimeline
        stops={timelineStops}
        onPressStop={(stopId) => router.push({ pathname: '/paradero/[id]', params: { id: String(stopId) } })}
      />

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
    </MapSheet>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  center: { alignItems: 'center', gap: Spacing.three, paddingVertical: Spacing.four },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three },
  title: { flex: 1 },
  statusRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: Spacing.three },
  schedules: { gap: Spacing.one },
});
