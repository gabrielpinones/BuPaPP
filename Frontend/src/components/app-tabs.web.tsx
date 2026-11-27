import {
  TabList, Tabs,
  TabSlot, TabTrigger,
} from 'expo-router/ui';

import { Bell, Bus, Map, Route } from 'lucide-react-native';
import { StyleSheet, Text, View } from 'react-native';

import { useTheme } from '@/hooks/use-theme';

export default function AppTabs() {
  const colors = useTheme();

  return (
    // Tabs solo registra los TabTrigger de un TabList que sea hijo directo.
    <Tabs style={styles.container}>
      <TabList
        style={[
          styles.sidebar,
          { backgroundColor: colors.backgroundElement },
        ]}
      >
        <Text style={[styles.brand, { color: colors.tabBarText }]}>VoyBus</Text>

        <TabTrigger name="home" href="/home" style={styles.tab}>
          <Map color={colors.tabBarText} size={21} />
          <Text style={[styles.tabText, { color: colors.tabBarText }]}>Mapa</Text>
        </TabTrigger>

        <TabTrigger name="explore" href="/explore" style={styles.tab}>
          <Route color={colors.tabBarText} size={21} />
          <Text style={[styles.tabText, { color: colors.tabBarText }]}>Líneas</Text>
        </TabTrigger>

        <TabTrigger name="viaje" href="/viaje" style={styles.tab}>
          <Bus color={colors.tabBarText} size={21} />
          <Text style={[styles.tabText, { color: colors.tabBarText }]}>Viaje</Text>
        </TabTrigger>

        <TabTrigger name="avisos" href="/avisos" style={styles.tab}>
          <Bell color={colors.tabBarText} size={21} />
          <Text style={[styles.tabText, { color: colors.tabBarText }]}>Avisos</Text>
        </TabTrigger>
      </TabList>

      <View style={styles.content}>
        <TabSlot />
      </View>
    </Tabs>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    flexDirection: 'row',
  },
  sidebar: {
    width: 190,
    flexDirection: 'column',
    justifyContent: 'flex-start',
    paddingTop: 25,
    paddingHorizontal: 12,
    gap: 12,
  },
  brand: {
    fontSize: 21,
    fontWeight: 'bold',
    padding: 12,
    marginBottom: 20,
  },
  tab: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 13,
    borderRadius: 9,
  },
  tabText: {
    fontSize: 14,
    fontWeight: '600',
  },
  content: {
    flex: 1,
    minWidth: 0,
  },
});