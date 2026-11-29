import { useLocalSearchParams } from 'expo-router';
import { Text } from 'react-native';

import AdminScreen from '@/components/admin/AdminScreen';
import { ADMIN_SECTIONS } from '@/components/admin/sections';
import { Card } from '@/components/ui';
import { Type } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

export default function AdminSectionScreen() {
  const { section } = useLocalSearchParams<{ section: string }>();
  const theme = useTheme();
  const data = ADMIN_SECTIONS.find((s) => s.id === section);

  if (!data) {
    return (
      <AdminScreen title="No encontrada">
        <Text style={[Type.body, { color: theme.text }]}>Esta sección no existe.</Text>
      </AdminScreen>
    );
  }

  return (
    <AdminScreen title={data.title}>
      <Card>
        <Text style={[Type.label, { color: theme.text }]}>En construcción</Text>
        <Text style={[Type.heading, { color: theme.text }]}>Esta pantalla contendrá</Text>
        {data.planned.map((item) => (
          <Text key={item} style={[Type.body, { color: theme.text }]}>
            • {item}
          </Text>
        ))}
      </Card>
    </AdminScreen>
  );
}