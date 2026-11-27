import { Tabs } from 'expo-router';
import { Bell, Bus, Map, Route, type LucideIcon } from 'lucide-react-native';
import { StyleSheet, Text, View } from 'react-native';

import { useUnreadCount, useUnreadSync } from '@/components/notices';
import { Border, Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

function TabPillIcon({
  icon: Icon,
  focused,
}: {
  icon: LucideIcon;
  focused: boolean;
}) {
  const theme = useTheme();
  return (
    <View
      aria-hidden
      style={[
        styles.pill,
        {
          backgroundColor: focused ? theme.surface : 'transparent',
          borderColor: focused ? theme.border : 'transparent',
        },
      ]}
    >
      <Icon color={theme.text} size={22} strokeWidth={focused ? 2.25 : 2} />
    </View>
  );
}

export default function AppTabs() {
  const theme = useTheme();
  useUnreadSync();
  const unreadCount = useUnreadCount();
  const unreadBadge = unreadCount > 0 ? (unreadCount > 99 ? '99+' : unreadCount) : undefined;
  const avisosAccessibilityLabel =
    unreadCount > 0 ? `Avisos, ${unreadCount} sin leer` : 'Avisos';

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        animation: 'none',
        tabBarStyle: {
          backgroundColor: theme.background,
          borderTopWidth: Border.thin,
          borderTopColor: theme.border,
          paddingTop: Spacing.one,
        },
        tabBarActiveTintColor: theme.text,
        tabBarInactiveTintColor: theme.text,
        tabBarLabel: ({ focused, color, children }) => (
          <Text
            style={[
              styles.label,
              { color, fontWeight: focused ? '700' : '400' },
            ]}
          >
            {children}
          </Text>
        ),
      }}
    >
      <Tabs.Screen
        name="home"
        options={{
          title: 'Mapa',
          tabBarIcon: ({ focused }) => <TabPillIcon icon={Map} focused={focused} />,
        }}
      />

      <Tabs.Screen
        name="explore"
        options={{
          title: 'Líneas',
          tabBarIcon: ({ focused }) => <TabPillIcon icon={Route} focused={focused} />,
        }}
      />

      <Tabs.Screen
        name="viaje"
        options={{
          title: 'Viaje',
          tabBarIcon: ({ focused }) => <TabPillIcon icon={Bus} focused={focused} />,
        }}
      />

      <Tabs.Screen
        name="avisos"
        options={{
          title: 'Avisos',
          tabBarAccessibilityLabel: avisosAccessibilityLabel,
          tabBarBadge: unreadBadge,
          tabBarBadgeStyle: {
            backgroundColor: theme.primary,
            color: theme.onPrimary,
            borderWidth: Border.strong,
            borderColor: theme.background,
            fontWeight: '700',
            fontSize: 11,
          },
          tabBarIcon: ({ focused }) => <TabPillIcon icon={Bell} focused={focused} />,
        }}
      />
    </Tabs>
  );
}

const styles = StyleSheet.create({
  pill: {
    minWidth: 56,
    height: 32,
    borderRadius: Radius.pill,
    borderWidth: Border.thin,
    alignItems: 'center',
    justifyContent: 'center',
  },
  label: {
    fontSize: 12,
    lineHeight: 16,
  },
});
