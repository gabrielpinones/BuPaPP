import { useRouter, type Href } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { ADMIN_SECTIONS, type AdminSection } from '@/components/admin/sections';
import MapPanelLayout from '@/components/MapPanelLayout';
import { getAdminSummary } from '@/services/adminOpsService';
import { ApiError } from '@/services/api';
import { useSession } from '@/services/session';

type Summary = { drivers: number; vehicles: number; activeShifts: number };

export default function AdminView() {
  const router = useRouter();
  const { user } = useSession();

  const [summary, setSummary] = useState<Summary | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    getAdminSummary()
      .then(setSummary)
      .catch((e) =>
        setError(e instanceof ApiError ? e.message : 'No se pudo cargar el resumen.'),
      );
  }, []);

  const countText = (s: AdminSection) =>
    s.count ? (summary ? `${summary[s.count]} ${s.countSuffix ?? ''}` : '…') : null;

  return (
    <MapPanelLayout
      title={`Bienvenido, ${user?.name ?? ''}`}
      onProfile={() => router.push('/profile')}
      summary={
        <>
          <Text style={styles.cardTitle}>Panel de administración</Text>
          <Text style={styles.row}>
            {summary
              ? `${summary.drivers} conductores · ${summary.vehicles} vehículos · ${summary.activeShifts} turnos en curso`
              : 'Cargando resumen…'}
          </Text>
        </>
      }
    >
      <View style={styles.container}>
        {error && <Text style={styles.message}>{error}</Text>}

        <Text style={styles.sectionTitle}>Gestión de la operación</Text>

        {ADMIN_SECTIONS.map((s) => (
          <Pressable
            key={s.id}
            style={({ pressed }) => [styles.card, pressed && styles.pressed]}
            onPress={() => router.push(`/(admin)/${s.id}` as Href)}
            accessibilityRole="button"
            accessibilityLabel={s.title}
          >
            <View style={styles.iconBox}>
              <Text style={styles.icon}>{s.icon}</Text>
            </View>
            <View style={styles.info}>
              <Text style={styles.title}>{s.title}</Text>
              <Text style={styles.description}>{s.description}</Text>
            </View>
            <View style={styles.right}>
              {countText(s) && <Text style={styles.count}>{countText(s)}</Text>}
              <Text style={styles.arrow}>›</Text>
            </View>
          </Pressable>
        ))}
      </View>
    </MapPanelLayout>
  );
}

const styles = StyleSheet.create({
  container: { width: '100%', maxWidth: 460, alignSelf: 'center', gap: 12 },
  message: {
    backgroundColor: '#FBE9E7',
    color: '#8A2D1F',
    padding: 12,
    borderRadius: 10,
    fontSize: 14,
  },
  sectionTitle: { fontSize: 15, fontWeight: 'bold', color: '#26343B' },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#DCE9EC',
    padding: 14,
  },
  pressed: { opacity: 0.65 },
  iconBox: {
    width: 44,
    height: 44,
    borderRadius: 12,
    backgroundColor: '#DCE9EC',
    alignItems: 'center',
    justifyContent: 'center',
  },
  icon: { fontSize: 22 },
  info: { flex: 1 },
  title: { fontSize: 15, fontWeight: 'bold', color: '#26343B' },
  description: { fontSize: 12, color: '#718087', marginTop: 3 },
  right: { alignItems: 'flex-end' },
  count: { fontSize: 12, fontWeight: '600', color: '#526C76' },
  arrow: { fontSize: 22, color: '#526C76' },
  cardTitle: { fontSize: 17, fontWeight: 'bold', color: '#26343B' },
  row: { fontSize: 14, color: '#26343B' },
});