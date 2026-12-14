import { useRouter } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';

import { unreadCountText, type AdminNoticeTarget } from '@/components/admin/adminNoticeRules';
import ExpandableSection from '@/components/admin/ExpandableSection';
import { LiveTripPanel } from '@/components/admin/LiveTripPanel';
import { SECTION_BODIES } from '@/components/admin/SectionBodies';
import { ADMIN_SECTIONS, type AdminSection } from '@/components/admin/sections';
import { useAdminLive } from '@/components/admin/use-admin-live';
import { useAdminPush } from '@/components/admin/use-admin-push';
import type { MapMarker } from '@/components/map/types';
import MapPanelLayout from '@/components/MapPanelLayout';
import { useUnreadCount, useUnreadSync } from '@/components/notices';
import { Banner, BANNER_ICONS, Card } from '@/components/ui';
import { Spacing, Type } from '@/constants/theme';
import { useKeyboardFocusRing } from '@/hooks/use-keyboard-focus-ring';
import { useTheme } from '@/hooks/use-theme';
import { getAdminSummary, type LiveVehicle } from '@/services/admin';
import { ApiError } from '@/services/api';
import { useSession } from '@/services/session';

type Summary = { drivers: number; vehicles: number; activeShifts: number; openIncidents: number };

const LIVE_TRIP_ID = 'admin-live-trip';

const hhmmss = (iso: string) =>
  new Date(iso).toLocaleTimeString('es-CL', { hour: '2-digit', minute: '2-digit', second: '2-digit' });

export default function AdminView() {
  const router = useRouter();
  const theme = useTheme();
  const { user } = useSession();

  const [summary, setSummary] = useState<Summary | null>(null);
  const { vehicles, error: liveError } = useAdminLive();
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [focus, setFocus] = useState<{ incidentId?: number } | null>(null);
  const [selectedTrip, setSelectedTrip] = useState<number | null>(null);
  // Cuenta las veces que un aviso abrió un viaje: cada una vuelve a llevar la vista al panel.
  const [tripScroll, setTripScroll] = useState(0);
  const unreadNotices = useUnreadCount();
  const [summaryKey, setSummaryKey] = useState(0);
  const refreshSummary = useCallback(() => setSummaryKey((k) => k + 1), []);

  useEffect(() => {
    let active = true;
    getAdminSummary()
      .then((data) => {
        if (!active) return;
        setSummary(data);
        setError(null);
      })
      .catch((e) => {
        if (active) setError(e instanceof ApiError ? e.message : 'No se pudo cargar el resumen.');
      });
    return () => {
      active = false;
    };
  }, [summaryKey]);

  useEffect(() => {
    if (tripScroll === 0 || Platform.OS !== 'web' || typeof document === 'undefined') return;
    document.getElementById(LIVE_TRIP_ID)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, [tripScroll]);

  const toggleSection = (id: string) => {
    setOpen(open === id ? null : id);
    setFocus(null);
  };

  const openTarget = (target: AdminNoticeTarget) => {
    if (!target) return;
    if ('trip' in target) {
      setOpen(null);
      setFocus(null);
      setSelectedTrip(target.trip);
      setTripScroll((n) => n + 1);
      return;
    }
    setOpen(target.section);
    setFocus(target.section === 'incidents' ? { incidentId: target.incidentId } : null);
  };

  useUnreadSync();
  useAdminPush(openTarget);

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

  const countText = (s: AdminSection) => {
    if (s.count === 'unreadNotices') return unreadCountText(unreadNotices);
    return s.count ? (summary ? `${summary[s.count]} ${s.countSuffix ?? ''}` : '…') : null;
  };

  return (
    <MapPanelLayout
      title={`Bienvenido, ${user?.name ?? ''}`}
      onProfile={() => router.push('/profile')}
      markers={markers}
      onMarkerPress={(marker) => setSelectedTrip(Number(marker.id.replace('trip-', '')))}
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

        {selectedTrip !== null && (
          <View nativeID={LIVE_TRIP_ID}>
            <LiveTripPanel tripId={selectedTrip} onClose={() => setSelectedTrip(null)} />
          </View>
        )}

        <Text role="heading" style={[Type.heading, { color: theme.text }]}>
          En circulación ({vehicles.length})
        </Text>
        {liveError && (
          <Banner
            variant="error"
            icon={BANNER_ICONS.error}
            title="No se pudo cargar el mapa en vivo"
            message={liveError}
          />
        )}
        {vehicles.length === 0 ? (
          <Text style={[Type.body, { color: theme.text }]}>No hay vehículos con viaje en curso.</Text>
        ) : (
          vehicles.map((v) => (
            <LiveVehicleCard key={v.tripId} vehicle={v} onPress={() => setSelectedTrip(v.tripId)} />
          ))
        )}

        <Text role="heading" style={[Type.heading, { color: theme.text }]}>
          Gestión de la operación
        </Text>

        {ADMIN_SECTIONS.map((s) => {
          const Body = SECTION_BODIES[s.id];
          return (
            <ExpandableSection
              key={s.id}
              icon={s.icon}
              title={s.title}
              description={s.description}
              trailing={countText(s)}
              expanded={open === s.id}
              onToggle={() => toggleSection(s.id)}
            >
              <Body
                onChanged={refreshSummary}
                focus={focus ?? undefined}
                onOpenTarget={openTarget}
              />
            </ExpandableSection>
          );
        })}
      </View>
    </MapPanelLayout>
  );
}

function LiveVehicleCard({ vehicle: v, onPress }: { vehicle: LiveVehicle; onPress: () => void }) {
  const theme = useTheme();
  const focus = useKeyboardFocusRing();
  const title = `${v.vehicleIdentifier} · ${v.line.name}`;
  return (
    <Pressable
      role="button"
      accessibilityLabel={`${title}. Ver detalle del viaje`}
      onPress={onPress}
      {...focus.handlers}
      style={focus.ringStyle}
    >
      <Card>
        <Text style={[Type.bodyStrong, { color: theme.text }]}>{title}</Text>
        <Text style={[Type.caption, { color: theme.text }]}>
          {v.direction === 'OUTBOUND' ? 'Ida' : 'Vuelta'} ·{' '}
          {v.stale
            ? `Ubicación atrasada, última actualización ${hhmmss(v.at)}`
            : `Actualizado ${hhmmss(v.at)}`}
        </Text>
      </Card>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  container: { width: '100%', maxWidth: 460, alignSelf: 'center', gap: Spacing.three },
});