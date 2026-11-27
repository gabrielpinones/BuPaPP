import { Redirect } from 'expo-router';
import { ActivityIndicator, StyleSheet, View } from 'react-native';

import { useTheme } from '@/hooks/use-theme';
import { useSession } from '@/services/session';

export default function Index() {
  const { status } = useSession();
  const colors = useTheme();

  if (status === 'restoring') {
    return (
      <View style={[styles.loading, { backgroundColor: colors.background }]}>
        <ActivityIndicator size="large" color={colors.primary} />
      </View>
    );
  }

  if (status === 'none') {
    return <Redirect href="/login" />;
  }
  ///login
  if (status === 'guest' || status === 'user') {
    return <Redirect href="/(tabs)/home" />;
  }

  if (status === 'driver') {
    return <Redirect href="/(driver)/DriverView" />;
  }

  if (status === 'admin') {
    return <Redirect href="/(admin)/AdminView" />;
  }

  return null;
}

const styles = StyleSheet.create({
  loading: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
});
