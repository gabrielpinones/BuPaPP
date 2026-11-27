import { Tabs } from 'expo-router';
import { Map, Route } from 'lucide-react-native';
import { useColorScheme } from '@/hooks/use-color-scheme';

import { Colors } from '@/constants/theme';

export default function AppTabs() {
  const scheme = useColorScheme();
  const colors = Colors[scheme === 'dark' ? 'dark' : 'light'];

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarStyle: {
          backgroundColor: colors.backgroundElement,
        },
        tabBarActiveTintColor: colors.tabBarText,
        tabBarInactiveTintColor: colors.tabBarText,
        tabBarLabelStyle: {
          fontSize: 12,
        },
      }}
    >
      <Tabs.Screen
        name="home"
        options={{
          title: 'Mapa',
          tabBarIcon: ({ color }) => <Map color={color} size={24} />,
        }}
      />

      <Tabs.Screen
        name="explore"
        options={{
          title: 'Líneas',
          tabBarIcon: ({ color }) => <Route color={color} size={24} />,
        }}
      />
    </Tabs>
  );
}