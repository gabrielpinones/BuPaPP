import { Text, View } from 'react-native';

import { useTheme } from '@/hooks/use-theme';

// Marcador de la pestaña Viaje: lo reemplaza el bloque B4.
export default function ViajeScreen() {
  const colors = useTheme();
  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <Text style={{ color: colors.text }}>Viaje</Text>
    </View>
  );
}
