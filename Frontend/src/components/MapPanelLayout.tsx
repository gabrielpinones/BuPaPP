import { User } from 'lucide-react-native';
import { useState, type ReactNode } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import MapView from '@/components/map/MapView';
import type { MapMarker } from '@/components/map/types';
import { Border, Radius, Spacing, Type } from '@/constants/theme';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { useKeyboardFocusRing } from '@/hooks/use-keyboard-focus-ring';
import { useTheme } from '@/hooks/use-theme';

const WIDE_BREAKPOINT = 900;
const PANEL_WIDTH = 420;

interface Props {
  title: string;
  onProfile: () => void;
  summary: ReactNode;
  children: ReactNode;
  markers?: MapMarker[];
  onMarkerPress?: (marker: MapMarker) => void;
}

export default function MapPanelLayout({
  title,
  onProfile,
  summary,
  children,
  markers,
  onMarkerPress,
}: Props) {
  const { width } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const [expanded, setExpanded] = useState(false);
  const [sheetHeight, setSheetHeight] = useState(0);
  const theme = useTheme();
  const dark = useColorScheme() === 'dark';
  const profileFocus = useKeyboardFocusRing();
  const handleFocus = useKeyboardFocusRing();
  const titleStyle = [Type.heading, { color: theme.text }];

  const profileButton = (
    <Pressable
      onPress={onProfile}
      {...profileFocus.handlers}
      style={[
        styles.profileButton,
        { backgroundColor: theme.surface, borderColor: theme.border },
        profileFocus.ringStyle,
      ]}
      accessibilityRole="button"
      accessibilityLabel="Abrir mi perfil"
    >
      <User size={20} color={theme.text} strokeWidth={2} aria-hidden />
    </Pressable>
  );

  // Web / pantalla ancha: mapa a la izquierda, panel a la derecha.
  if (width >= WIDE_BREAKPOINT) {
    return (
      <View style={[styles.wideScreen, { backgroundColor: theme.background }]}>
        <View style={styles.mapWide}>
          <MapView markers={markers} onMarkerPress={onMarkerPress} dark={dark} />
        </View>
        <View style={[styles.sidePanel, { backgroundColor: theme.background, borderLeftColor: theme.border }]}>
          <View
            style={[styles.panelHeader, { backgroundColor: theme.background, borderBottomColor: theme.border }]}
          >
            {profileButton}
            <Text style={titleStyle}>{title}</Text>
          </View>
          <ScrollView contentContainerStyle={styles.panelContent}>{children}</ScrollView>
        </View>
      </View>
    );
  }

  // App / pantalla angosta: mapa completo y tarjeta inferior expandible.
  return (
    <View style={[styles.narrowScreen, { backgroundColor: theme.background }]}>
      <View style={StyleSheet.absoluteFill}>
        <MapView markers={markers} onMarkerPress={onMarkerPress} dark={dark} bottomInset={sheetHeight} />
      </View>

      <View style={[styles.floatingProfile, { top: insets.top + 12 }]}>{profileButton}</View>

      <View
        onLayout={(event) => setSheetHeight(event.nativeEvent.layout.height)}
        style={[
          styles.sheet,
          { backgroundColor: theme.background, borderColor: theme.border },
          expanded && styles.sheetExpanded,
        ]}
      >
        <Pressable
          onPress={() => setExpanded(!expanded)}
          {...handleFocus.handlers}
          style={[styles.handleArea, handleFocus.ringStyle]}
          accessibilityRole="button"
          accessibilityLabel={expanded ? 'Ocultar panel' : 'Ver panel completo'}
        >
          <View style={[styles.handle, { backgroundColor: theme.border }]} />
          <Text style={[Type.label, styles.handleText, { color: theme.textSecondary }]}>{expanded ? 'Ocultar ▼' : 'Ver todo ▲'}</Text>
        </Pressable>

        {expanded ? (
          <ScrollView style={styles.sheetScroll} contentContainerStyle={styles.sheetContent}>
            <Text style={titleStyle}>{title}</Text>
            {children}
          </ScrollView>
        ) : (
          <View style={styles.sheetContent}>{summary}</View>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wideScreen: { flex: 1, flexDirection: 'row' },
  mapWide: { flex: 1 },
  sidePanel: {
    width: PANEL_WIDTH,
    borderLeftWidth: Border.thin,
  },
  panelHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 16,
    borderBottomWidth: Border.thin,
  },
  panelContent: { padding: 16 },

  narrowScreen: { flex: 1 },
  floatingProfile: { position: 'absolute', right: 16, zIndex: 2000 },
  sheet: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    zIndex: 2000,
    borderTopLeftRadius: Radius.xl,
    borderTopRightRadius: Radius.xl,
    borderWidth: Border.thin,
  },
  sheetExpanded: { height: '85%' },
  sheetScroll: { flex: 1 },
  sheetContent: { paddingHorizontal: 20, paddingBottom: 20, gap: 8 },
  handleArea: { alignItems: 'center', paddingVertical: 10, marginHorizontal: Spacing.three },
  handle: { width: 38, height: 4, borderRadius: 4 },
  handleText: { marginTop: 6 },

  profileButton: {
    width: 42,
    height: 42,
    borderRadius: 21,
    borderWidth: Border.thin,
    alignItems: 'center',
    justifyContent: 'center',
  },
});