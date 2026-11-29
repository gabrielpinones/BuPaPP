import { useRouter } from 'expo-router';
import type { ReactNode } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';

import { ScreenHeader } from '@/components/ui';
import { MaxContentWidth, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

export default function AdminScreen({ title, children }: { title: string; children: ReactNode }) {
  const router = useRouter();
  const theme = useTheme();

  const goBack = () => (router.canGoBack() ? router.back() : router.replace('/(admin)/AdminView'));

  return (
    <View style={[styles.screen, { backgroundColor: theme.background }]}>
      <ScreenHeader title={title} onBack={goBack} />
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.container}>{children}</View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: { flexGrow: 1, padding: Spacing.three },
  container: { width: '100%', maxWidth: MaxContentWidth, alignSelf: 'center', gap: Spacing.three },
});