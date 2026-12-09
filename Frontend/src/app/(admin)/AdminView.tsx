<<<<<<< HEAD
import { useRouter } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import ExpandableSection from '@/components/admin/ExpandableSection';
import { SECTION_BODIES } from '@/components/admin/SectionBodies';
import { ADMIN_SECTIONS, type AdminSection } from '@/components/admin/sections';
import type { MapMarker } from '@/components/map/types';
import MapPanelLayout from '@/components/MapPanelLayout';
import { Banner, BANNER_ICONS, Card } from '@/components/ui';
import { Spacing, Type } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { getAdminSummary, getLiveVehicles, type LiveVehicle } from '@/services/admin';
import { ApiError } from '@/services/api';
=======
import { useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { getAdminSummary } from '@/services/adminOpsServices';
import { ApiError } from '@/services/api';
import { useSignOut } from '@/hooks/use-sign-out';
>>>>>>> origin/front/pasajero
import { useSession } from '@/services/session';

type Summary = { drivers: number; vehicles: number; activeShifts: number };

<<<<<<< HEAD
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
  const [open, setOpen] = useState<string | null>(null);
=======
const SECTIONS: {
  id: string;
  req: string;
  title: string;
  description: string;
  icon: string;
  count?: keyof Summary;
}[] = [
  { id: 'drivers', req: 'ADM-02', title: 'Conductores', description: 'Cuentas y estado de los conductores.', icon: '👥', count: 'drivers' },
  { id: 'vehicles', req: 'ADM-02', title: 'Vehículos', description: 'Flota, patentes y estado operativo.', icon: '🚌', count: 'vehicles' },
  { id: 'shifts', req: 'ADM-03', title: 'Turnos en curso', description: 'Asignaciones y cumplimiento.', icon: '🗓️', count: 'activeShifts' },
  { id: 'network', req: 'ADM-01', title: 'Líneas y paraderos', description: 'Recorridos, horarios y paraderos.', icon: '🛣️' },
  { id: 'monitor', req: 'ADM-04', title: 'Monitoreo y mapa', description: 'Vehículos en circulación.', icon: '🗺️' },
  { id: 'alerts', req: 'NTF-03', title: 'Avisos', description: 'Turnos sin iniciar e incidencias.', icon: '🔔' },
];

export default function AdminView() {
  const { user } = useSession();
  const confirmSignOut = useSignOut();

  const [summary, setSummary] = useState<Summary | null>(null);
  const [error, setError] = useState<string | null>(null);
>>>>>>> origin/front/pasajero

  useEffect(() => {
    getAdminSummary()
      .then(setSummary)
      .catch((e) =>
        setError(e instanceof ApiError ? e.message : 'No se pudo cargar el resumen.'),
      );
  }, []);

<<<<<<< HEAD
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
          const Body = SECTION_BODIES[s.id];
          return (
            <ExpandableSection
              key={s.id}
              icon={s.icon}
              title={s.title}
              description={s.description}
              trailing={countText(s)}
              expanded={open === s.id}
              onToggle={() => setOpen(open === s.id ? null : s.id)}
            >
              <Body />
            </ExpandableSection>
          );
        })}
      </View>
    </MapPanelLayout>
=======
  return (
    <View style={styles.screen}>
      <View style={styles.topBar}>
        <Pressable
          onPress={confirmSignOut}
          style={styles.backButton}
          accessibilityLabel="Cerrar sesión"
        >
          <Text style={styles.backText}>←</Text>
        </Pressable>
        <Text style={styles.topTitle}>Panel de administración</Text>
      </View>

      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.container}>
          <Text style={styles.welcome}>Bienvenido, {user?.name}</Text>

          {error && <Text style={styles.message}>{error}</Text>}

          <Text style={styles.sectionTitle}>Gestión de la operación</Text>

          <View style={styles.grid}>
            {SECTIONS.map((s) => (
              <View key={s.id} style={styles.card}>
                <View style={styles.cardHeader}>
                  <View style={styles.iconContainer}>
                    <Text style={styles.icon}>{s.icon}</Text>
                  </View>
                  <Text style={styles.req}>{s.req}</Text>
                </View>
                <Text style={styles.cardTitle}>{s.title}</Text>
                <Text style={styles.cardDescription}>{s.description}</Text>
                <Text style={styles.cardValue}>
                  {s.count ? (summary ? String(summary[s.count]) : '…') : 'Próximamente'}
                </Text>
              </View>
            ))}
          </View>

          <Pressable style={styles.logoutButton} onPress={confirmSignOut}>
            <Text style={styles.logoutText}>Cerrar sesión</Text>
          </Pressable>
        </View>
      </ScrollView>
    </View>
>>>>>>> origin/front/pasajero
  );
}

const styles = StyleSheet.create({
<<<<<<< HEAD
  container: { width: '100%', maxWidth: 460, alignSelf: 'center', gap: Spacing.three },
=======
  screen: { flex: 1, backgroundColor: '#F5F7F8' },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingTop: 48,
    paddingHorizontal: 16,
    paddingBottom: 12,
    backgroundColor: '#26343B',
  },
  backButton: {
    width: 40,
    height: 40,
    borderRadius: 10,
    backgroundColor: '#DCE9EC',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
  },
  backText: { fontSize: 20, color: '#26343B', fontWeight: 'bold' },
  topTitle: { fontSize: 18, fontWeight: 'bold', color: '#F5F7F8' },
  content: { flexGrow: 1, padding: 20 },
  container: { width: '100%', maxWidth: 850, alignSelf: 'center', gap: 16 },
  welcome: { fontSize: 20, fontWeight: 'bold', color: '#26343B' },
  message: {
    backgroundColor: '#FBE9E7',
    color: '#8A2D1F',
    padding: 12,
    borderRadius: 10,
    fontSize: 14,
  },
  sectionTitle: { fontSize: 17, fontWeight: 'bold', color: '#26343B' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 14 },
  card: {
    flexGrow: 1,
    flexBasis: '46%',
    minHeight: 160,
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#DCE9EC',
    padding: 16,
  },
  cardHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  iconContainer: {
    width: 46,
    height: 46,
    borderRadius: 12,
    backgroundColor: '#DCE9EC',
    alignItems: 'center',
    justifyContent: 'center',
  },
  icon: { fontSize: 24 },
  req: { fontSize: 11, color: '#929DA2', fontWeight: '600' },
  cardTitle: { fontSize: 15, fontWeight: 'bold', color: '#26343B', marginTop: 12 },
  cardDescription: { fontSize: 12, color: '#718087', marginTop: 4, lineHeight: 18 },
  cardValue: { fontSize: 18, fontWeight: 'bold', color: '#526C76', marginTop: 10 },
  primaryButton: {
    flex: 1,
    height: 44,
    borderRadius: 10,
    backgroundColor: '#26343B',
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryText: { color: '#F5F7F8', fontWeight: 'bold', fontSize: 14 },
  secondaryButton: {
    flex: 1,
    height: 44,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#C6D8DE',
    backgroundColor: '#F5F7F8',
    alignItems: 'center',
    justifyContent: 'center',
  },
  secondaryText: { color: '#26343B', fontWeight: '600', fontSize: 14 },
  logoutButton: {
    height: 48,
    borderRadius: 10,
    backgroundColor: '#26343B',
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 8,
  },
  logoutText: { color: '#F5F7F8', fontWeight: 'bold', fontSize: 15 },
>>>>>>> origin/front/pasajero
});