import { useState, type ReactNode } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import MapView from '@/components/map/MapView';
import type { MapMarker, MapPolyline } from '@/components/map/types';
import { Border, Elevation, Radius, Spacing, Touch, Type } from '@/constants/theme';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { useTheme } from '@/hooks/use-theme';

const WIDE_BREAKPOINT = 900;
const PANEL_WIDTH = 420;

interface Props {
  title: string;
  onProfile: () => void;
  summary: ReactNode;
  children: ReactNode;
  markers?: MapMarker[];
  polylines?: MapPolyline[];
  onMarkerPress?: (marker: MapMarker) => void;
}

export default function MapPanelLayout({
  title,
  onProfile,
  summary,
  children,
  markers,
  polylines,
  onMarkerPress,
}: Props) {
  const { width } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const theme = useTheme();
  const dark = useColorScheme() === 'dark';
  const [expanded, setExpanded] = useState(false);

  const map = (
    <MapView dark={dark} markers={markers} polylines={polylines} onMarkerPress={onMarkerPress} />
  );

  const profileButton = (
    <Pressable
      onPress={onProfile}
      style={[styles.profileButton, { backgroundColor: theme.surface, borderColor: theme.border }]}
      accessibilityRole="button"
      accessibilityLabel="Abrir mi perfil"
    >
      <Text style={styles.profileIcon}>👤</Text>
    </Pressable>
  );

  // Web / pantalla ancha: mapa a la izquierda, panel a la derecha.
  if (width >= WIDE_BREAKPOINT) {
    return (
      <View style={[styles.wideScreen, { backgroundColor: theme.background }]}>
        <View style={styles.mapWide}>{map}</View>
        <View
          style={[styles.sidePanel, { backgroundColor: theme.background, borderLeftColor: theme.border }]}
        >
          <View
            style={[styles.panelHeader, { backgroundColor: theme.surface, borderBottomColor: theme.border }]}
          >
            {profileButton}
            <Text style={[styles.title, styles.panelTitle, { color: theme.text }]}>{title}</Text>
          </View>
          <ScrollView contentContainerStyle={styles.panelContent}>{children}</ScrollView>
        </View>
      </View>
    );
  }

  // App / pantalla angosta: mapa completo y tarjeta inferior expandible.
  return (
    <View style={[styles.narrowScreen, { backgroundColor: theme.background }]}>
      <View style={StyleSheet.absoluteFill}>{map}</View>

      <View style={[styles.floatingProfile, { top: insets.top + Spacing.three }]}>{profileButton}</View>

      <View
        style={[
          styles.sheet,
          expanded && styles.sheetExpanded,
          { backgroundColor: theme.background, borderColor: theme.border },
        ]}
      >
        <Pressable
          onPress={() => setExpanded(!expanded)}
          style={styles.handleArea}
          accessibilityRole="button"
          accessibilityLabel={expanded ? 'Ocultar panel' : 'Ver panel completo'}
        >
          <View style={[styles.handle, { backgroundColor: theme.border }]} />
          <Text style={[styles.handleText, { color: theme.text }]}>
            {expanded ? 'Ocultar ▼' : 'Ver todo ▲'}
          </Text>
        </Pressable>

        {expanded ? (
          <ScrollView style={styles.sheetScroll} contentContainerStyle={styles.sheetContent}>
            <Text style={[styles.title, { color: theme.text }]}>{title}</Text>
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
  sidePanel: { width: PANEL_WIDTH, borderLeftWidth: Border.thin },
  panelHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
    padding: Spacing.three,
    borderBottomWidth: Border.thin,
  },
  panelContent: { padding: Spacing.three },
  title: { ...Type.heading },
  panelTitle: { flex: 1 },

  narrowScreen: { flex: 1 },
  floatingProfile: { position: 'absolute', right: Spacing.three, zIndex: 2000 },
  sheet: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    zIndex: 2000,
    borderTopLeftRadius: Radius.xl,
    borderTopRightRadius: Radius.xl,
    borderWidth: Border.thin,
    ...Elevation.card,
  },
  sheetExpanded: { height: '85%' },
  sheetScroll: { flex: 1 },
  sheetContent: { paddingHorizontal: Spacing.four, paddingBottom: Spacing.four, gap: Spacing.two },
  handleArea: { alignItems: 'center', justifyContent: 'center', minHeight: Touch.min },
  handle: { width: 40, height: 4, borderRadius: Radius.pill },
  handleText: { ...Type.label, marginTop: Spacing.one },

  profileButton: {
    minWidth: Touch.min,
    minHeight: Touch.min,
    borderRadius: Radius.pill,
    borderWidth: Border.thin,
    alignItems: 'center',
    justifyContent: 'center',
  },
  profileIcon: { fontSize: 22 },
});