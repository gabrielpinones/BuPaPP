import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, PixelRatio, Platform, StyleSheet, Text, View } from 'react-native';
import WebView, { type WebViewMessageEvent } from 'react-native-webview';

import { Colors } from '@/constants/theme';

import { buildMapHtml } from './mapHtml';
import {
  DEFAULT_CENTER,
  DEFAULT_ZOOM,
  type MapMarker,
  type MapPolyline,
  type MapViewProps,
} from './types';

const EMPTY_MARKERS: MapMarker[] = [];
const EMPTY_POLYLINES: MapPolyline[] = [];

function serializeForInject(value: unknown): string {
  return JSON.stringify(value)
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
}

export default function MapView({
  markers = EMPTY_MARKERS,
  polylines = EMPTY_POLYLINES,
  fitToPolylines = false,
  center = DEFAULT_CENTER,
  zoom = DEFAULT_ZOOM,
  onMarkerPress,
  dark = false,
  bottomInset = 0,
}: MapViewProps) {
  const colors = dark ? Colors.dark : Colors.light;
  // react-native-webview declara WebView<P = undefined>; con TS 6 eso deja las props en never.
  const webviewRef = useRef<WebView<object> | null>(null);
  const [loading, setLoading] = useState(true);
  const [ready, setReady] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  // El HTML se arma una sola vez (con el tema inicial); los cambios de tema se inyectan sin recargar.
  const [source] = useState(() => ({ html: buildMapHtml(dark) }));

  useEffect(() => {
    if (!ready) return;
    webviewRef.current?.injectJavaScript(
      `if (window.__setDark) { window.__setDark(${dark ? 'true' : 'false'}); } true;`,
    );
  }, [ready, dark]);

  useEffect(() => {
    if (!ready) return;
    webviewRef.current?.injectJavaScript(
      `if (window.__setBottomInset) { window.__setBottomInset(${bottomInset}); } true;`,
    );
  }, [ready, bottomInset]);

  // Sincroniza los marcadores al terminar de cargar y cada vez que cambian.
  useEffect(() => {
    if (!ready) return;
    const serialized = serializeForInject(markers);
    webviewRef.current?.injectJavaScript(
      `if (window.__setMarkers) { window.__setMarkers(${serialized}); } true;`,
    );
  }, [ready, markers]);

  // Sincroniza los recorridos y, si se pide, encuadra el mapa en ellos.
  useEffect(() => {
    if (!ready) return;
    const serialized = serializeForInject(polylines);
    webviewRef.current?.injectJavaScript(
      `if (window.__setPolylines) { window.__setPolylines(${serialized}, ${fitToPolylines ? 'true' : 'false'}); } true;`,
    );
  }, [ready, polylines, fitToPolylines]);

  // Sincroniza centro y zoom cuando la vista está lista o cambian las props.
  // Si el mapa encuadra recorridos, no se fuerza el centro por defecto.
  const fitsPolylines = fitToPolylines && polylines.length > 0;
  useEffect(() => {
    if (!ready || fitsPolylines) return;
    webviewRef.current?.injectJavaScript(
      `if (window.__setView) { window.__setView(${center.lat}, ${center.lng}, ${zoom}); } true;`,
    );
  }, [ready, fitsPolylines, center.lat, center.lng, zoom]);

  const handleLoad = useCallback(() => {
    setLoading(false);
    setLoadError(null);
    setReady(true);
  }, []);

  const handleError = useCallback(() => {
    setLoading(false);
    setReady(false);
    setLoadError('No se pudo cargar el mapa. Revisa tu conexión a internet e inténtalo nuevamente.');
  }, []);

  const handleMessage = useCallback(
    (event: WebViewMessageEvent) => {
      try {
        const data = JSON.parse(event.nativeEvent.data) as {
          type?: string;
          id?: string;
          message?: string;
        };

        if (data.type === 'error') {
          setLoading(false);
          setReady(false);
          setLoadError(
            data.message || 'No se pudo cargar el mapa. Revisa tu conexión a internet.',
          );
          return;
        }

        if (data.type === 'marker' && typeof data.id === 'string' && onMarkerPress) {
          const found = markers.find((marker) => marker.id === data.id);
          if (found) {
            onMarkerPress(found);
          }
        }
      } catch {
        // Se ignoran mensajes que no correspondan a JSON válido.
      }
    },
    [markers, onMarkerPress],
  );

  if (loadError) {
    return (
      <View style={[styles.errorContainer, { backgroundColor: colors.background }]}>
        <View style={[styles.errorCard, { backgroundColor: colors.surface, borderColor: colors.border }]}>
          <Text style={[styles.errorTitle, { color: colors.text }]}>No se pudo mostrar el mapa</Text>
          <Text style={[styles.errorDescription, { color: colors.textSecondary }]}>{loadError}</Text>
        </View>
      </View>
    );
  }

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      <WebView<object>
        ref={webviewRef}
        source={source}
        originWhitelist={['*']}
        javaScriptEnabled
        domStorageEnabled
        // Android: los rótulos del mapa siguen el tamaño de texto del sistema.
        textZoom={Platform.OS === 'android' ? Math.round(PixelRatio.getFontScale() * 100) : undefined}
        onLoad={handleLoad}
        onError={handleError}
        onMessage={handleMessage}
        style={[styles.webview, { backgroundColor: colors.background }]}
      />

      {loading ? (
        <View style={[styles.loadingOverlay, { backgroundColor: colors.background }]}>
          <ActivityIndicator size="large" color={colors.text} />
          <Text style={[styles.loadingText, { color: colors.text }]}>Cargando mapa…</Text>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: Colors.light.background,
  },
  webview: {
    flex: 1,
    backgroundColor: Colors.light.background,
  },
  loadingOverlay: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: Colors.light.background,
    justifyContent: 'center',
    alignItems: 'center',
    gap: 10,
  },
  loadingText: {
    color: Colors.light.text,
    fontSize: 14,
    fontWeight: '600',
  },
  errorContainer: {
    flex: 1,
    backgroundColor: Colors.light.background,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
  },
  errorCard: {
    backgroundColor: Colors.light.surface,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: Colors.light.border,
    padding: 20,
    width: '100%',
    maxWidth: 360,
  },
  errorTitle: {
    color: Colors.light.text,
    fontSize: 16,
    fontWeight: 'bold',
    marginBottom: 8,
  },
  errorDescription: {
    color: Colors.light.textSecondary,
    fontSize: 13,
    lineHeight: 19,
  },
});
