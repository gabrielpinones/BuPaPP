import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import WebView, { type WebViewMessageEvent } from 'react-native-webview';

import {
  DEFAULT_CENTER,
  DEFAULT_ZOOM,
  type MapMarker,
  type MapPolyline,
  type MapViewProps,
} from './types';

const EMPTY_MARKERS: MapMarker[] = [];
const EMPTY_POLYLINES: MapPolyline[] = [];

// Construye el HTML estático del mapa una sola vez con Leaflet 1.9.4 y OpenStreetMap.
function buildMapHtml(): string {
  return `<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no" />
  <link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css" />
  <style>
    html, body, #map {
      margin: 0;
      padding: 0;
      width: 100%;
      height: 100%;
      background: #F2F5F0;
    }
  </style>
</head>
<body>
  <div id="map"></div>
  <script src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js"></script>
  <script>
    (function () {
      function postToApp(payload) {
        if (window.ReactNativeWebView && window.ReactNativeWebView.postMessage) {
          window.ReactNativeWebView.postMessage(JSON.stringify(payload));
        }
      }

      if (typeof L === 'undefined') {
        postToApp({
          type: 'error',
          message: 'No se pudo cargar la librería del mapa. Revisa tu conexión a internet.'
        });
        return;
      }

      var map = L.map('map', { zoomControl: true }).setView(
        [${DEFAULT_CENTER.lat}, ${DEFAULT_CENTER.lng}],
        ${DEFAULT_ZOOM}
      );

      L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
        maxZoom: 19
      }).addTo(map);

      var lineLayer = L.layerGroup().addTo(map);
      var markerLayer = L.layerGroup().addTo(map);
      var colorPattern = /^(#[0-9a-fA-F]{3,8}|[a-zA-Z]+|rgba?\\([\\d,\\s.%]+\\))$/;

      function sanitizeColor(value) {
        if (typeof value === 'string') {
          var trimmed = value.trim();
          if (colorPattern.test(trimmed)) return trimmed;
        }
        return '#3F464D';
      }

      function escapeHtml(value) {
        return String(value == null ? '' : value)
          .replace(/&/g, '&amp;')
          .replace(/</g, '&lt;')
          .replace(/>/g, '&gt;')
          .replace(/"/g, '&quot;')
          .replace(/'/g, '&#39;');
      }

      var stopIcon = L.divIcon({
        className: '',
        html: '<div style="width:16px;height:16px;border-radius:50%;background:#B7CBD3;border:3px solid #3F464D;box-shadow:0 2px 5px #0005;"></div>',
        iconSize: [16, 16],
        iconAnchor: [8, 8]
      });

      function createVehicleIcon(color) {
        var bg = sanitizeColor(color);
        return L.divIcon({
          className: '',
          html: '<div style="width:30px;height:30px;border-radius:50%;background:' + bg + ';border:3px solid white;box-shadow:0 2px 6px #0005;display:flex;align-items:center;justify-content:center;color:white;font-size:15px;">🚌</div>',
          iconSize: [30, 30],
          iconAnchor: [15, 15]
        });
      }

      window.__setMarkers = function (input) {
        var list = typeof input === 'string' ? JSON.parse(input) : input;
        if (!Array.isArray(list)) return;

        markerLayer.clearLayers();

        for (var i = 0; i < list.length; i++) {
          var item = list[i];
          if (!item || typeof item.lat !== 'number' || typeof item.lng !== 'number') continue;

          var icon = item.kind === 'vehicle' ? createVehicleIcon(item.color) : stopIcon;
          var marker = L.marker([item.lat, item.lng], { icon: icon });
          var popupHtml = '<strong>' + escapeHtml(item.title) + '</strong>' +
            (item.subtitle
              ? '<div style="margin-top:2px;font-size:12px;color:#526C76;">' + escapeHtml(item.subtitle) + '</div>'
              : '');
          marker.bindPopup(popupHtml);

          (function (markerId) {
            marker.on('click', function () {
              postToApp({ type: 'marker', id: markerId });
            });
          })(item.id);

          marker.addTo(markerLayer);
        }
      };

      window.__setPolylines = function (input, fit) {
        var list = typeof input === 'string' ? JSON.parse(input) : input;
        if (!Array.isArray(list)) return;

        lineLayer.clearLayers();
        var bounds = [];

        for (var i = 0; i < list.length; i++) {
          var item = list[i];
          if (!item || !Array.isArray(item.coords) || item.coords.length < 2) continue;
          L.polyline(item.coords, { color: sanitizeColor(item.color), weight: 5, opacity: 0.85 }).addTo(lineLayer);
          for (var j = 0; j < item.coords.length; j++) bounds.push(item.coords[j]);
        }

        if (fit && bounds.length > 1) {
          map.fitBounds(bounds, { padding: [24, 24] });
        }
      };

      window.__setView = function (lat, lng, zoom) {
        if (typeof lat !== 'number' || typeof lng !== 'number') return;
        var targetZoom = typeof zoom === 'number' ? zoom : map.getZoom();
        map.setView([lat, lng], targetZoom);
      };
    })();
  </script>
</body>
</html>`;
}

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
}: MapViewProps) {
  // react-native-webview declara WebView<P = undefined>; con TS 6 eso deja las props en never.
  const webviewRef = useRef<WebView<object> | null>(null);
  const [loading, setLoading] = useState(true);
  const [ready, setReady] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  const source = useMemo(() => ({ html: buildMapHtml() }), []);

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
      <View style={styles.errorContainer}>
        <View style={styles.errorCard}>
          <Text style={styles.errorTitle}>No se pudo mostrar el mapa</Text>
          <Text style={styles.errorDescription}>{loadError}</Text>
        </View>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <WebView<object>
        ref={webviewRef}
        source={source}
        originWhitelist={['*']}
        javaScriptEnabled
        domStorageEnabled
        onLoad={handleLoad}
        onError={handleError}
        onMessage={handleMessage}
        style={styles.webview}
      />

      {loading ? (
        <View style={styles.loadingOverlay}>
          <ActivityIndicator size="large" color="#496F5B" />
          <Text style={styles.loadingText}>Cargando mapa…</Text>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#F2F5F0',
  },
  webview: {
    flex: 1,
    backgroundColor: '#F2F5F0',
  },
  loadingOverlay: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: '#F2F5F0',
    justifyContent: 'center',
    alignItems: 'center',
    gap: 10,
  },
  loadingText: {
    color: '#3F464D',
    fontSize: 14,
    fontWeight: '600',
  },
  errorContainer: {
    flex: 1,
    backgroundColor: '#F2F5F0',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
  },
  errorCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#B7CBD3',
    padding: 20,
    width: '100%',
    maxWidth: 360,
  },
  errorTitle: {
    color: '#3F464D',
    fontSize: 16,
    fontWeight: 'bold',
    marginBottom: 8,
  },
  errorDescription: {
    color: '#59636A',
    fontSize: 13,
    lineHeight: 19,
  },
});
