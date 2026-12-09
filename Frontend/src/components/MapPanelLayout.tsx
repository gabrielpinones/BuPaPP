import { useState, type ReactNode } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import MapView from '@/components/map/MapView';
<<<<<<< HEAD
import type { MapMarker, MapPolyline } from '@/components/map/types';
import { Border, Elevation, Radius, Spacing, Touch, Type } from '@/constants/theme';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { useTheme } from '@/hooks/use-theme';
=======
import type { MapMarker } from '@/components/map/types';
>>>>>>> origin/front/pasajero

const WIDE_BREAKPOINT = 900;
const PANEL_WIDTH = 420;

interface Props {
  title: string;
  onProfile: () => void;
  summary: ReactNode;
  children: ReactNode;
  markers?: MapMarker[];
<<<<<<< HEAD
  polylines?: MapPolyline[];
=======
>>>>>>> origin/front/pasajero
  onMarkerPress?: (marker: MapMarker) => void;
}

export default function MapPanelLayout({
  title,
  onProfile,
  summary,
  children,
  markers,
<<<<<<< HEAD
  polylines,
=======
>>>>>>> origin/front/pasajero
  onMarkerPress,
}: Props) {
  const { width } = useWindowDimensions();
  const insets = useSafeAreaInsets();
<<<<<<< HEAD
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
=======
  const [expanded, setExpanded] = useState(false);

  const profileButton = (
    <Pressable
      onPress={onProfile}
      style={styles.profileButton}
>>>>>>> origin/front/pasajero
      accessibilityRole="button"
      accessibilityLabel="Abrir mi perfil"
    >
      <Text style={styles.profileIcon}>👤</Text>
    </Pressable>
  );

  // Web / pantalla ancha: mapa a la izquierda, panel a la derecha.
  if (width >= WIDE_BREAKPOINT) {
    return (
<<<<<<< HEAD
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
=======
      <View style={styles.wideScreen}>
        <View style={styles.mapWide}>
          <MapView markers={markers} onMarkerPress={onMarkerPress} />
        </View>
        <View style={styles.sidePanel}>
          <View style={styles.panelHeader}>
            {profileButton}
            <Text style={styles.title}>{title}</Text>
>>>>>>> origin/front/pasajero
          </View>
          <ScrollView contentContainerStyle={styles.panelContent}>{children}</ScrollView>
        </View>
      </View>
    );
  }

  // App / pantalla angosta: mapa completo y tarjeta inferior expandible.
  return (
<<<<<<< HEAD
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
=======
    <View style={styles.narrowScreen}>
      <View style={StyleSheet.absoluteFill}>
        <MapView markers={markers} onMarkerPress={onMarkerPress} />
      </View>

      <View style={[styles.floatingProfile, { top: insets.top + 12 }]}>{profileButton}</View>

      <View style={[styles.sheet, expanded && styles.sheetExpanded]}>
>>>>>>> origin/front/pasajero
        <Pressable
          onPress={() => setExpanded(!expanded)}
          style={styles.handleArea}
          accessibilityRole="button"
          accessibilityLabel={expanded ? 'Ocultar panel' : 'Ver panel completo'}
        >
<<<<<<< HEAD
          <View style={[styles.handle, { backgroundColor: theme.border }]} />
          <Text style={[styles.handleText, { color: theme.text }]}>
            {expanded ? 'Ocultar ▼' : 'Ver todo ▲'}
          </Text>
=======
          <View style={styles.handle} />
          <Text style={styles.handleText}>{expanded ? 'Ocultar ▼' : 'Ver todo ▲'}</Text>
>>>>>>> origin/front/pasajero
        </Pressable>

        {expanded ? (
          <ScrollView style={styles.sheetScroll} contentContainerStyle={styles.sheetContent}>
<<<<<<< HEAD
            <Text style={[styles.title, { color: theme.text }]}>{title}</Text>
=======
            <Text style={styles.title}>{title}</Text>
>>>>>>> origin/front/pasajero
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
<<<<<<< HEAD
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
=======
  wideScreen: { flex: 1, flexDirection: 'row', backgroundColor: '#F5F7F8' },
  mapWide: { flex: 1 },
  sidePanel: {
    width: PANEL_WIDTH,
    backgroundColor: '#F5F7F8',
    borderLeftWidth: 1,
    borderLeftColor: '#DCE9EC',
  },
  panelHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 16,
    borderBottomWidth: 1,
    borderBottomColor: '#DCE9EC',
    backgroundColor: '#FFFFFF',
  },
  panelContent: { padding: 16 },
  title: { fontSize: 18, fontWeight: 'bold', color: '#26343B' },

  narrowScreen: { flex: 1, backgroundColor: '#F5F7F8' },
  floatingProfile: { position: 'absolute', right: 16, zIndex: 2000 },
>>>>>>> origin/front/pasajero
  sheet: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    zIndex: 2000,
<<<<<<< HEAD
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
=======
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    borderWidth: 1,
    borderColor: '#DCE9EC',
  },
  sheetExpanded: { height: '85%' },
  sheetScroll: { flex: 1 },
  sheetContent: { paddingHorizontal: 20, paddingBottom: 20, gap: 8 },
  handleArea: { alignItems: 'center', paddingVertical: 10 },
  handle: { width: 38, height: 4, borderRadius: 4, backgroundColor: '#C6D8DE' },
  handleText: { fontSize: 12, color: '#526C76', marginTop: 6, fontWeight: '600' },

  profileButton: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: '#DCE9EC',
    borderWidth: 1,
    borderColor: '#C6D8DE',
    alignItems: 'center',
    justifyContent: 'center',
  },
  profileIcon: { fontSize: 21 },
>>>>>>> origin/front/pasajero
});