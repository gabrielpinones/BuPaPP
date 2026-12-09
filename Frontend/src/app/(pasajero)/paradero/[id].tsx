import { Redirect, useLocalSearchParams, useRouter } from 'expo-router';
import { ChevronRight, CircleAlert, Star } from 'lucide-react-native';
import { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';

import MapView from '@/components/map/MapView';
import type { MapMarker } from '@/components/map/types';
import { FavoriteButton } from '@/components/network/FavoriteButton';
import { LineCode } from '@/components/network/LineCode';
import { MapSheet } from '@/components/network/MapSheet';
import { isNotFound, messageFor } from '@/components/network/errors';
import { useFavorites } from '@/components/network/use-favorites';
import { Banner, BANNER_ICONS, Button, Card, ConfirmDialog } from '@/components/ui';
import { Spacing, Type } from '@/constants/theme';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { useTheme } from '@/hooks/use-theme';
import { getStop, type RouteDirection, type StopDetail } from '@/services/networkService';

interface LineAtStop {
  lineId: number;
  code: string;
  name: string;
  color: string;
  directions: RouteDirection[];
}

function directionText(directions: RouteDirection[]): string {
  if (directions.length > 1) return 'Ida y vuelta';
  return directions[0] === 'INBOUND' ? 'Solo vuelta' : 'Solo ida';
}

// getStop trae una fila por dirección: se agrupa por línea.
function groupLines(stop: StopDetail): LineAtStop[] {
  const byLine = new Map<number, LineAtStop>();
  for (const ref of stop.lines) {
    const found = byLine.get(ref.lineId);
    if (found) {
      if (!found.directions.includes(ref.direction)) found.directions.push(ref.direction);
    } else {
      byLine.set(ref.lineId, {
        lineId: ref.lineId,
        code: ref.code,
        name: ref.name,
        color: ref.color,
        directions: [ref.direction],
      });
    }
  }
  return Array.from(byLine.values());
}

export default function StopDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const stopId = Number(id);
  const router = useRouter();
  const theme = useTheme();
  const dark = useColorScheme() === 'dark';
  const favorites = useFavorites();

  const [stop, setStop] = useState<StopDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<{ message: string; notFound: boolean } | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [guestDialog, setGuestDialog] = useState(false);

  const validId = Number.isInteger(stopId) && stopId > 0;

  useEffect(() => {
    if (!validId) return;
    let active = true;
    getStop(stopId)
      .then((data) => {
        if (!active) return;
        setStop(data);
        setError(null);
      })
      .catch((e) => {
        if (active) setError({ message: messageFor(e, 'paradero'), notFound: isNotFound(e) });
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [stopId, validId, attempt]);

  const lines = useMemo(() => (stop ? groupLines(stop) : []), [stop]);
  const markers = useMemo<MapMarker[]>(
    () =>
      stop
        ? [
            {
              id: `stop-${stop.id}`,
              kind: 'stop',
              lat: stop.latitude,
              lng: stop.longitude,
              title: stop.name,
              subtitle: stop.code,
              label: stop.name,
              labelAlways: true,
<<<<<<< HEAD
=======
              labelPriority: 2,
>>>>>>> origin/front/pasajero
            },
          ]
        : [],
    [stop],
  );

  const goBack = () => {
    if (router.canGoBack()) router.back();
    else router.replace('/');
  };

  if (!validId) return <Redirect href="/explore" />;

  if (loading || error || !stop) {
    return (
      <MapSheet mapRatio={0.3} map={<View style={[styles.fill, { backgroundColor: theme.surface }]} />} onBack={goBack}>
        {loading ? (
          <View role="progressbar" accessibilityLabel="Cargando el paradero" style={styles.center}>
            <ActivityIndicator size="large" color={theme.primary} />
            <Text style={[Type.body, { color: theme.text }]}>Cargando el paradero…</Text>
          </View>
        ) : (
          <View style={styles.center}>
            <Banner
              variant="error"
              icon={CircleAlert}
              title={error?.notFound ? 'No encontramos el paradero' : 'No se pudo cargar el paradero'}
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

  return (
    <MapSheet
      mapRatio={0.3}
      onBack={goBack}
      map={<MapView markers={markers} center={{ lat: stop.latitude, lng: stop.longitude }} zoom={16} dark={dark} />}
    >
      <View style={styles.titleRow}>
        <View style={styles.titleText}>
          <Text role="heading" aria-level={1} style={[Type.title, { color: theme.text }]}>
            {stop.name}
          </Text>
          <Text style={[Type.body, { color: theme.textSecondary }]}>Código {stop.code}</Text>
        </View>
        <FavoriteButton
          active={favorites.hasStop(stop.id)}
          subject={`el paradero ${stop.name}`}
          busy={favorites.busy}
          onPress={() => (favorites.isUser ? void favorites.toggleStop(stop.id) : setGuestDialog(true))}
        />
      </View>

      {!stop.isActive ? (
        <Banner
          variant="stale"
          icon={BANNER_ICONS.stale}
          title="Paradero fuera de servicio"
          message="Los buses no se detienen aquí por ahora."
        />
      ) : null}

      {favorites.error ? (
        <Banner variant="error" icon={BANNER_ICONS.error} title="No se guardó el favorito" message={favorites.error} />
      ) : null}

      <Text role="heading" aria-level={2} style={[Type.label, { color: theme.textSecondary }]}>
        Líneas que pasan
      </Text>
      {lines.length === 0 ? (
        <View style={styles.empty}>
          <Text style={[Type.body, { color: theme.text }]}>Ninguna línea pasa por este paradero por ahora.</Text>
          <Button label="Ver las líneas" onPress={() => router.replace('/explore')} />
        </View>
      ) : (
        lines.map((item) => (
          <Card
            key={item.lineId}
            onPress={() => router.push({ pathname: '/linea/[id]', params: { id: String(item.lineId) } })}
            accessibilityLabel={`Línea ${item.code}, ${item.name}. ${directionText(item.directions)}. Ver recorrido`}
            style={styles.lineCard}
          >
            <LineCode code={item.code} color={item.color} />
            <View style={styles.titleText}>
              <Text style={[Type.bodyStrong, { color: theme.text }]}>{item.name}</Text>
              <Text style={[Type.caption, { color: theme.textSecondary }]}>{directionText(item.directions)}</Text>
            </View>
            <View aria-hidden>
              <ChevronRight size={20} color={theme.text} strokeWidth={2} />
            </View>
          </Card>
        ))
      )}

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
  titleText: { flex: 1, gap: Spacing.half },
  empty: { gap: Spacing.three },
  lineCard: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three },
});
