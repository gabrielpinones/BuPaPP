import { useRouter, type Href } from 'expo-router';
import { ChevronRight } from 'lucide-react-native';
import { useEffect, useMemo, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { ADMIN_SECTIONS, type AdminSection } from '@/components/admin/sections';
import type { MapMarker } from '@/components/map/types';
import MapPanelLayout from '@/components/MapPanelLayout';
import { Banner, BANNER_ICONS, Card } from '@/components/ui';
import { Spacing, Type } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { getAdminSummary, getLiveVehicles, type LiveVehicle } from '@/services/adminOpsService';
import { ApiError } from '@/services/api';
import { useSession } from '@/services/session';

type Summary = { drivers: number; vehicles: number; activeShifts: number };

const LIVE_REFRESH_MS = 5000;

const hhmmss = (iso: string) =>
  new Date(iso).toLocaleTimeString('es-CL', { hour: '2-digit', minute: '2-digit', second: '2-digit' });

export default function AdminView() {
  const router = useRouter();
  const theme = useTheme();
  const { user } = useSession();

  const [summary, setSummary] = useState<Summary | null>(null);
  const [vehicles, setVehicles] = useState<LiveVehicle[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    getAdminSummary()
      .then(setSummary)
      .catch((e) =>
        setError(e instanceof ApiError ? e.message : 'No se pudo cargar el resumen.'),
      );
  }, []);

  // Posiciones en vivo: se consultan cada 5 s (el socket vehicle:position queda para después).
  useEffect(() => {
    let active = true;
    const load = () =>
      getLiveVehicles()
        .then((res) => {
          if (active) setVehicles(res.items);
        })
        .catch(() => {
          // La siguiente consulta lo reintenta.
        });
    load();
    const timer = setInterval(load, LIVE_REFRESH_MS);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, []);

  const markers = useMemo<MapMarker[]>(
    () =>
      vehicles.map((v) => ({
        id: `trip-${v.tripId}`,
        kind: 'vehicle',
        lat: v.latitude,
        lng: v.longitude,
        title: `${v.vehicleIdentifier} · Línea ${v.line.code}`,
        subtitle: v.stale
          ? `Ubicación atrasada · última actualización ${hhmmss(v.at)}`
          : `Actualizado ${hhmmss(v.at)}`,
        stale: v.stale,
      })),
    [vehicles],
  );

  const countText = (s: AdminSection) =>
    s.count ? (summary ? `${summary[s.count]} ${s.countSuffix ?? ''}` : '…') : null;

  return (
    <MapPanelLayout
      title={`Bienvenido, ${user?.name ?? ''}`}
      onProfile={() => router.push('/profile')}
      markers={markers}
      summary={
        <>
          <Text style={[Type.heading, { color: theme.text }]}>Panel de administración</Text>
          <Text style={[Type.body, { color: theme.text }]}>
            {summary
              ? `${summary.drivers} conductores · ${summary.vehicles} vehículos · ${summary.activeShifts} turnos en curso`
              : 'Cargando resumen…'}
          </Text>
          <Text style={[Type.body, { color: theme.text }]}>{vehicles.length} en circulación</Text>
        </>
      }
    >
      <View style={styles.container}>
        {error && (
          <Banner
            variant="error"
            icon={BANNER_ICONS.error}
            title="No se pudo cargar el resumen"
            message={error}
          />
        )}

        <Text role="heading" style={[Type.heading, { color: theme.text }]}>
          En circulación ({vehicles.length})
        </Text>
        {vehicles.length === 0 ? (
          <Text style={[Type.body, { color: theme.text }]}>No hay vehículos con viaje en curso.</Text>
        ) : (
          vehicles.map((v) => (
            <Card key={v.tripId}>
              <Text style={[Type.bodyStrong, { color: theme.text }]}>
                {v.vehicleIdentifier} · {v.line.name}
              </Text>
              <Text style={[Type.caption, { color: theme.text }]}>
                {v.direction === 'OUTBOUND' ? 'Ida' : 'Vuelta'} ·{' '}
                {v.stale
                  ? `Ubicación atrasada, última actualización ${hhmmss(v.at)}`
                  : `Actualizado ${hhmmss(v.at)}`}
              </Text>
            </Card>
          ))
        )}

        <Text role="heading" style={[Type.heading, { color: theme.text }]}>
          Gestión de la operación
        </Text>

        {ADMIN_SECTIONS.map((s) => {
          const Icon = s.icon;
          const count = countText(s);
          return (
            <Card
              key={s.id}
              onPress={() => router.push(`/(admin)/${s.id}` as Href)}
              accessibilityLabel={s.title}
              style={styles.row}
            >
              <Icon size={26} color={theme.text} strokeWidth={2} aria-hidden />
              <View style={styles.info}>
                <Text style={[Type.bodyStrong, { color: theme.text }]}>{s.title}</Text>
                <Text style={[Type.caption, { color: theme.text }]}>{s.description}</Text>
              </View>
              <View style={styles.right}>
                {count ? <Text style={[Type.label, { color: theme.text }]}>{count}</Text> : null}
                <ChevronRight size={22} color={theme.text} strokeWidth={2} aria-hidden />
              </View>
            </Card>
          );
        })}
      </View>
    </MapPanelLayout>
  );
}

const styles = StyleSheet.create({
  container: { width: '100%', maxWidth: 460, alignSelf: 'center', gap: Spacing.three },
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three },
  info: { flex: 1, gap: Spacing.one },
  right: { alignItems: 'flex-end', gap: Spacing.one },
});