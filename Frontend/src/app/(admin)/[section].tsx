import { useLocalSearchParams } from 'expo-router';
import { StyleSheet, Text, View } from 'react-native';

import AdminScreen from '@/components/admin/AdminScreen';
import { ADMIN_SECTIONS } from '@/components/admin/sections';

export default function AdminSectionScreen() {
  const { section } = useLocalSearchParams<{ section: string }>();
  const data = ADMIN_SECTIONS.find((s) => s.id === section);

  if (!data) {
    return (
      <AdminScreen title="No encontrada">
        <Text style={styles.muted}>Esta sección no existe.</Text>
      </AdminScreen>
    );
  }

  return (
    <AdminScreen title={data.title}>
      <View style={styles.card}>
        <Text style={styles.badge}>En construcción</Text>
        <Text style={styles.cardTitle}>Esta pantalla contendrá</Text>
        {data.planned.map((item) => (
          <Text key={item} style={styles.item}>
            • {item}
          </Text>
        ))}
      </View>
    </AdminScreen>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    borderWidth: 1,
    borderColor: '#DCE9EC',
    padding: 20,
    gap: 8,
  },
  badge: {
    alignSelf: 'flex-start',
    backgroundColor: '#DCE9EC',
    color: '#526C76',
    fontSize: 12,
    fontWeight: '600',
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 16,
    overflow: 'hidden',
  },
  cardTitle: { fontSize: 17, fontWeight: 'bold', color: '#26343B', marginTop: 4 },
  item: { fontSize: 14, color: '#26343B', lineHeight: 22 },
  muted: { fontSize: 14, color: '#718087' },
});