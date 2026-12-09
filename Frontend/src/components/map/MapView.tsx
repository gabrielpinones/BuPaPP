import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, PixelRatio, Platform, StyleSheet, Text, View } from 'react-native';
import WebView, { type WebViewMessageEvent } from 'react-native-webview';

import { Colors, Palette } from '@/constants/theme';

<<<<<<< HEAD
import {
=======
import { DECLUTTER_JS } from './declutter';
import {
  BUS_ICON_SVG,
>>>>>>> origin/front/pasajero
  MAP_CSS,
  MAP_DARK_CLASS,
  MAP_ZOOM_LABELS_CLASS,
  STALE_CLOCK_SVG,
  TILE_DARK_FILTER,
} from './mapStyles';
import {
  DEFAULT_CENTER,
  DEFAULT_ZOOM,
  LABEL_MIN_ZOOM,
  type MapMarker,
  type MapPolyline,
  type MapViewProps,
} from './types';

const EMPTY_MARKERS: MapMarker[] = [];
const EMPTY_POLYLINES: MapPolyline[] = [];

// Construye el HTML estático del mapa una sola vez con Leaflet 1.9.4 y OpenStreetMap.
// `dark` solo fija el aspecto inicial; los cambios posteriores llegan por window.__setDark.
function buildMapHtml(dark: boolean): string {
  return `<!DOCTYPE html>
<html lang="es" class="${dark ? MAP_DARK_CLASS : ''}">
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
      background: ${Colors.light.background};
    }
    .${MAP_DARK_CLASS} body, .${MAP_DARK_CLASS} #map { background: ${Colors.dark.background}; }
    .${MAP_DARK_CLASS} .leaflet-tile-pane { filter: ${TILE_DARK_FILTER}; }
    ${MAP_CSS}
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
      var isDark = document.documentElement.classList.contains('${MAP_DARK_CLASS}');
      var lastMarkers = [];
      var lastPolylines = [];

      // Sin color en los datos se usa el color de texto del tema.
      function sanitizeColor(value) {
        if (typeof value === 'string') {
          var trimmed = value.trim();
          if (colorPattern.test(trimmed)) return trimmed;
        }
        return isDark ? '${Palette.smoke}' : '${Palette.ink}';
      }

      function escapeHtml(value) {
        return String(value == null ? '' : value)
          .replace(/&/g, '&amp;')
          .replace(/</g, '&lt;')
          .replace(/>/g, '&gt;')
          .replace(/"/g, '&quot;')
          .replace(/'/g, '&#39;');
      }

<<<<<<< HEAD
=======
      function clampPriority(value) {
        if (typeof value !== 'number' || !isFinite(value)) return 0;
        return Math.max(0, Math.min(9, Math.round(value)));
      }

      ${DECLUTTER_JS}

      var declutterFrame = 0;
      function scheduleDeclutter() {
        if (declutterFrame) return;
        declutterFrame = window.requestAnimationFrame(function () {
          declutterFrame = 0;
          vbDeclutter(map.getContainer());
        });
      }

>>>>>>> origin/front/pasajero
      var stopIcon = L.divIcon({
        className: '',
        html: '<div class="vb-stop"></div>',
        iconSize: [20, 20],
        iconAnchor: [10, 10]
      });

      function syncZoomLabels() {
        map.getContainer().classList.toggle('${MAP_ZOOM_LABELS_CLASS}', map.getZoom() >= ${LABEL_MIN_ZOOM});
<<<<<<< HEAD
      }
      map.on('zoomend', syncZoomLabels);
      syncZoomLabels();

=======
        scheduleDeclutter();
      }
      map.on('zoomend', syncZoomLabels);
      map.on('moveend', scheduleDeclutter);
      map.on('resize', scheduleDeclutter);
      syncZoomLabels();

      var busIconSvg = ${JSON.stringify(BUS_ICON_SVG)};
>>>>>>> origin/front/pasajero
      var staleClock = ${JSON.stringify(STALE_CLOCK_SVG)};
      var staleIcon = L.divIcon({
        className: '',
        html: '<div class="vb-bus-stale">' + staleClock + '</div>',
        iconSize: [30, 30],
        iconAnchor: [15, 15]
      });

      function createVehicleIcon(color) {
<<<<<<< HEAD
        var bg = sanitizeColor(color);
        return L.divIcon({
          className: '',
          html: '<div style="width:30px;height:30px;border-radius:50%;background:' + bg + ';border:3px solid ${Palette.smoke};box-shadow:0 2px 6px ${Palette.ink}55;display:flex;align-items:center;justify-content:center;color:${Palette.smoke};font-size:15px;">🚌</div>',
=======
        var dotColor = sanitizeColor(color);
        return L.divIcon({
          className: '',
          html: '<div class="vb-bus">' + busIconSvg + '<span class="vb-bus-dot" style="background:' + dotColor + '"></span></div>',
>>>>>>> origin/front/pasajero
          iconSize: [30, 30],
          iconAnchor: [15, 15]
        });
      }

      window.__setMarkers = function (input) {
        var list = typeof input === 'string' ? JSON.parse(input) : input;
        if (!Array.isArray(list)) return;
        lastMarkers = list;

        markerLayer.clearLayers();

        for (var i = 0; i < list.length; i++) {
          var item = list[i];
          if (!item || typeof item.lat !== 'number' || typeof item.lng !== 'number') continue;

          var icon = item.kind === 'vehicle' ? (item.stale ? staleIcon : createVehicleIcon(item.color)) : stopIcon;
          var marker = L.marker([item.lat, item.lng], { icon: icon });
          var popupHtml = '<strong>' + escapeHtml(item.title) + '</strong>' +
            (item.subtitle
              ? '<div class="vb-popup-sub">' + escapeHtml(item.subtitle) + '</div>'
              : '');
          if (item.kind === 'vehicle' && item.stale) {
            popupHtml += '<div class="vb-popup-sub">Sin señal</div>';
          }
          marker.bindPopup(popupHtml);
          if (item.kind === 'vehicle' && item.stale) {
<<<<<<< HEAD
            marker.bindTooltip('Sin señal', { permanent: true, direction: 'right', offset: [18, 0], className: 'vb-label vb-label--always' });
          }
          if (item.kind === 'stop' && item.label) {
=======
            marker.bindTooltip('Sin señal', { permanent: true, direction: 'right', offset: [18, 0], className: 'vb-label vb-label--always vb-prio-9' });
          }
          if (item.kind === 'stop' && item.label) {
            var prioClass = 'vb-prio-' + clampPriority(item.labelPriority);
>>>>>>> origin/front/pasajero
            marker.bindTooltip(escapeHtml(item.label), {
              permanent: true,
              direction: 'right',
              offset: [12, 0],
<<<<<<< HEAD
              className: item.labelAlways ? 'vb-label vb-label--always' : 'vb-label'
=======
              className: (item.labelAlways ? 'vb-label vb-label--always ' : 'vb-label ') + prioClass
>>>>>>> origin/front/pasajero
            });
          }

          (function (markerId) {
            marker.on('click', function () {
              postToApp({ type: 'marker', id: markerId });
            });
          })(item.id);

          marker.addTo(markerLayer);
        }
<<<<<<< HEAD
=======

        scheduleDeclutter();
>>>>>>> origin/front/pasajero
      };

      window.__setPolylines = function (input, fit) {
        var list = typeof input === 'string' ? JSON.parse(input) : input;
        if (!Array.isArray(list)) return;
        lastPolylines = list;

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

      // Cambia el tema sin recargar la página; los elementos sin color propio se vuelven a dibujar.
      window.__setDark = function (on) {
        on = !!on;
        if (on === isDark) return;
        isDark = on;
        document.documentElement.classList.toggle('${MAP_DARK_CLASS}', on);
        window.__setMarkers(lastMarkers);
        window.__setPolylines(lastPolylines, false);
<<<<<<< HEAD
=======
        scheduleDeclutter();
>>>>>>> origin/front/pasajero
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
  dark = false,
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
