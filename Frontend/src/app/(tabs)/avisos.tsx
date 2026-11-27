import { Text, View } from 'react-native';

import { useTheme } from '@/hooks/use-theme';

// Marcador de la pestaña Avisos: lo reemplaza el bloque B5.
export default function AvisosScreen() {
  const colors = useTheme();
  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <Text style={{ color: colors.text }}>Avisos</Text>
    </View>
  );
}
