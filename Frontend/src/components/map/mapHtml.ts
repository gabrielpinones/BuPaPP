import { Colors, Palette } from '@/constants/theme';

import { DECLUTTER_JS } from './declutter';
import {
  BUS_ICON_PX,
  BUS_ICON_SVG,
  COLOR_PATTERN,
  LABEL_PRIORITY_MAX,
  LEAFLET_CSS_URL,
  MAP_CSS,
  MAP_DARK_CLASS,
  MAP_ZOOM_LABELS_CLASS,
  STALE_CLOCK_SVG,
  STALE_LABEL_CLASS,
  STOP_ICON_HTML,
  STOP_ICON_PX,
  TILE_ATTRIBUTION,
  TILE_DARK_FILTER,
  TILE_URL,
} from './mapStyles';
import { DEFAULT_CENTER, DEFAULT_ZOOM, LABEL_MIN_ZOOM } from './types';

// Construye el HTML estático del mapa una sola vez con Leaflet 1.9.4 y OpenStreetMap.
// `dark` solo fija el aspecto inicial; los cambios posteriores llegan por window.__setDark.
export function buildMapHtml(dark: boolean): string {
  return `<!DOCTYPE html>
<html lang="es" class="${dark ? MAP_DARK_CLASS : ''}">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no" />
  <link rel="stylesheet" href="${LEAFLET_CSS_URL}" />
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

      var map = L.map('map', { zoomControl: false }).setView(
        [${DEFAULT_CENTER.lat}, ${DEFAULT_CENTER.lng}],
        ${DEFAULT_ZOOM}
      );

      L.control.zoom({ position: 'bottomright' }).addTo(map);

      L.tileLayer('${TILE_URL}', {
        attribution: '${TILE_ATTRIBUTION}',
        maxZoom: 19
      }).addTo(map);

      var lineLayer = L.layerGroup().addTo(map);
      var markerLayer = L.layerGroup().addTo(map);
      var colorPattern = ${COLOR_PATTERN};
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

      function clampPriority(value) {
        if (typeof value !== 'number' || !isFinite(value)) return 0;
        return Math.max(0, Math.min(${LABEL_PRIORITY_MAX}, Math.round(value)));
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

      var stopIcon = L.divIcon({
        className: '',
        html: '${STOP_ICON_HTML}',
        iconSize: [${STOP_ICON_PX}, ${STOP_ICON_PX}],
        iconAnchor: [${STOP_ICON_PX / 2}, ${STOP_ICON_PX / 2}]
      });

      function syncZoomLabels() {
        map.getContainer().classList.toggle('${MAP_ZOOM_LABELS_CLASS}', map.getZoom() >= ${LABEL_MIN_ZOOM});
        scheduleDeclutter();
      }
      map.on('zoomend', syncZoomLabels);
      map.on('moveend', scheduleDeclutter);
      map.on('resize', scheduleDeclutter);
      syncZoomLabels();

      var busIconSvg = ${JSON.stringify(BUS_ICON_SVG)};
      var staleClock = ${JSON.stringify(STALE_CLOCK_SVG)};
      var staleIcon = L.divIcon({
        className: '',
        html: '<div class="vb-bus-stale">' + staleClock + '</div>',
        iconSize: [${BUS_ICON_PX}, ${BUS_ICON_PX}],
        iconAnchor: [${BUS_ICON_PX / 2}, ${BUS_ICON_PX / 2}]
      });

      function createVehicleIcon(color) {
        var dotColor = sanitizeColor(color);
        return L.divIcon({
          className: '',
          html: '<div class="vb-bus">' + busIconSvg + '<span class="vb-bus-dot" style="background:' + dotColor + '"></span></div>',
          iconSize: [${BUS_ICON_PX}, ${BUS_ICON_PX}],
          iconAnchor: [${BUS_ICON_PX / 2}, ${BUS_ICON_PX / 2}]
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
          var marker = L.marker([item.lat, item.lng], { icon: icon, title: String(item.title == null ? '' : item.title) });
          var popupHtml = '<strong>' + escapeHtml(item.title) + '</strong>' +
            (item.subtitle
              ? '<div class="vb-popup-sub">' + escapeHtml(item.subtitle) + '</div>'
              : '');
          if (item.kind === 'vehicle' && item.stale) {
            popupHtml += '<div class="vb-popup-sub">Sin señal</div>';
          }
          marker.bindPopup(popupHtml);
          if (item.kind === 'vehicle' && item.stale) {
            marker.bindTooltip('Sin señal', { permanent: true, direction: 'right', offset: [18, 0], className: '${STALE_LABEL_CLASS}' });
          }
          if (item.kind === 'stop' && item.label) {
            var prioClass = 'vb-prio-' + clampPriority(item.labelPriority);
            marker.bindTooltip(escapeHtml(item.label), {
              permanent: true,
              direction: 'right',
              offset: [12, 0],
              className: (item.labelAlways ? 'vb-label vb-label--always ' : 'vb-label ') + prioClass
            });
          }

          (function (markerId, markerTitle) {
            marker.on('add', function (event) {
              var el = event.target.getElement();
              if (el) el.setAttribute('aria-label', markerTitle);
            });
            marker.on('click', function () {
              postToApp({ type: 'marker', id: markerId });
            });
          })(item.id, String(item.title == null ? '' : item.title));

          marker.addTo(markerLayer);
        }

        scheduleDeclutter();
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
        scheduleDeclutter();
      };

      window.__setBottomInset = function (px) {
        if (typeof px !== 'number') return;
        document.documentElement.style.setProperty('--vb-bottom-inset', px + 'px');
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
