import { ArrowLeft } from 'lucide-react-native';
import type { ReactNode } from 'react';
import { Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Border, MaxContentWidth, Radius, Spacing, Touch } from '@/constants/theme';
import { useKeyboardFocusRing } from '@/hooks/use-keyboard-focus-ring';
import { useTheme } from '@/hooks/use-theme';

export interface MapSheetProps {
  /** El mapa (ocupa la parte alta). */
  map: ReactNode;
  /** Parte de la altura de la pantalla que ocupa el mapa. */
  mapRatio?: number;
  onBack: () => void;
  children: ReactNode;
}

/** Barra con botón volver, mapa y hoja desplazable abajo (detalle de línea y de paradero). */
export function MapSheet({ map, mapRatio = 0.4, onBack, children }: MapSheetProps) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const { handlers, ringStyle } = useKeyboardFocusRing();
  const mapHeight = Math.round((height - Touch.min - Spacing.three - insets.top) * mapRatio);

  return (
    <View style={[styles.screen, { backgroundColor: theme.background }]}>
      <View style={[styles.bar, { paddingTop: insets.top + Spacing.two, backgroundColor: theme.background }]}>
        <Pressable
          role="button"
          accessibilityLabel="Volver"
          onPress={onBack}
          hitSlop={4}
          {...handlers}
          style={({ pressed }) => [
            styles.back,
            { borderColor: theme.border, backgroundColor: theme.background },
            pressed && styles.pressed,
            ringStyle,
          ]}
        >
          <ArrowLeft size={26} color={theme.text} strokeWidth={2} aria-hidden />
        </Pressable>
      </View>
      <View style={{ height: mapHeight + Radius.xl }}>{map}</View>

      <View
        style={[
          styles.sheet,
          { backgroundColor: theme.background, borderColor: theme.border },
        ]}
      >
        <View aria-hidden style={[styles.handle, { backgroundColor: theme.border }]} />
        <ScrollView
          style={styles.scroll}
          contentContainerStyle={[styles.content, { paddingBottom: Spacing.five + insets.bottom }]}
        >
          {children}
        </ScrollView>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  bar: { paddingHorizontal: Spacing.three, paddingBottom: Spacing.two },
  back: {
    width: Touch.min,
    height: Touch.min,
    borderRadius: Radius.pill,
    borderWidth: Border.thin,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pressed: { transform: [{ scale: 0.95 }] },
  // zIndex: el mapa de Leaflet crea su propio contexto (z-index 0) y taparía la hoja que lo solapa.
  sheet: {
    flex: 1,
    position: 'relative',
    zIndex: 1,
    marginTop: -Radius.xl,
    borderTopLeftRadius: Radius.xl,
    borderTopRightRadius: Radius.xl,
    borderWidth: Border.thin,
    borderBottomWidth: 0,
    overflow: 'hidden',
  },
  handle: {
    alignSelf: 'center',
    width: 40,
    height: 4,
    borderRadius: Radius.pill,
    marginTop: Spacing.two,
  },
  scroll: { flex: 1 },
  content: {
    width: '100%',
    maxWidth: MaxContentWidth,
    alignSelf: 'center',
    padding: Spacing.three,
    gap: Spacing.three,
  },
});
