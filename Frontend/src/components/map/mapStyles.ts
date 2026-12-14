import { Colors, Palette } from '@/constants/theme';

import { LABEL_MIN_ZOOM } from './types';

/**
 * Estilos de Leaflet compartidos por la versión web y el WebView nativo. Todo sale de la paleta:
 * el tema claro es el predeterminado y la clase `vb-dark` (en el contenedor del mapa o en <html>)
 * activa el oscuro. La clase `vb-zoom-labels` muestra los rótulos de paradero desde LABEL_MIN_ZOOM.
 */
export const MAP_DARK_CLASS = 'vb-dark';
export const MAP_ZOOM_LABELS_CLASS = 'vb-zoom-labels';
export const TILE_DARK_FILTER = 'invert(1) hue-rotate(180deg)';

export const LEAFLET_CSS_URL = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.css';
export const TILE_URL = 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png';
export const TILE_ATTRIBUTION =
  '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors';

// Colores aceptados en los datos de trazos y vehículos; cualquier otro cae al color del tema.
export const COLOR_PATTERN = /^(#[0-9a-fA-F]{3,8}|[a-zA-Z]+|rgba?\([\d,\s.%]+\))$/;

// Íconos cuadrados anclados al centro; el lado coincide con .vb-stop y .vb-bus de MAP_CSS.
export const STOP_ICON_HTML = '<div class="vb-stop"></div>';
export const STOP_ICON_PX = 20;
export const BUS_ICON_PX = 30;

// Una sola cifra: DECLUTTER_JS lee vb-prio-N con [0-9]. «Sin señal» lleva la máxima.
export const LABEL_PRIORITY_MAX = 9;
export const STALE_LABEL_CLASS = `vb-label vb-label--always vb-prio-${LABEL_PRIORITY_MAX}`;

const light = Colors.light;
const dark = Colors.dark;
// Sombra de elevación: ink con transparencia (único uso permitido de transparencia).
const shadow = `0 1px 4px ${Palette.ink}55`;

export const MAP_CSS = `
.leaflet-container { background: ${light.background}; font-family: system-ui, sans-serif; }
.vb-dark.leaflet-container, .vb-dark .leaflet-container { background: ${dark.background}; }

/* Paradero: punto relleno del color de texto del tema con un halo de 2 px del fondo. */
.vb-stop { box-sizing: border-box; width: 20px; height: 20px; border-radius: 50%;
  background: ${light.text}; border: 2px solid ${light.background}; box-shadow: ${shadow}; }
.vb-dark .vb-stop { background: ${dark.text}; border-color: ${dark.background}; }

/* Rótulo fijo del paradero: oculto hasta el zoom ${LABEL_MIN_ZOOM}, salvo el seleccionado o los de la línea abierta. */
.leaflet-tooltip.vb-label { background: ${light.noticeSurface}; color: ${light.text};
  border: 1.5px solid ${light.border}; border-radius: 8px; box-shadow: none;
  font: 600 0.84375rem/1.25 system-ui, sans-serif; padding: 2px 8px;
  white-space: nowrap; max-width: 11rem; overflow: hidden; text-overflow: ellipsis;
  opacity: 0; visibility: hidden; pointer-events: none; }
.leaflet-tooltip.vb-label::before { display: none; }
.${MAP_ZOOM_LABELS_CLASS} .leaflet-tooltip.vb-label, .leaflet-tooltip.vb-label.vb-label--always { opacity: 1; visibility: visible; }
.${MAP_ZOOM_LABELS_CLASS} .leaflet-tooltip.vb-label.vb-label--hidden,
.leaflet-tooltip.vb-label.vb-label--always.vb-label--hidden,
.leaflet-tooltip.vb-label.vb-label--hidden { opacity: 0; visibility: hidden; }
.vb-dark .leaflet-tooltip.vb-label { background: ${dark.background}; color: ${dark.text}; border-color: ${dark.border}; }

/* Bus activo: círculo del color de texto con ícono del color de fondo y punto del color de línea. */
.vb-bus { position: relative; box-sizing: border-box; width: 30px; height: 30px; border-radius: 50%;
  background: ${light.text}; color: ${light.background}; border: 3px solid ${light.background};
  box-shadow: 0 2px 6px ${Palette.ink}55; display: flex; align-items: center; justify-content: center; }
.vb-dark .vb-bus { background: ${dark.text}; color: ${dark.background}; border-color: ${dark.background}; }
.vb-bus-dot { position: absolute; top: -4px; right: -4px; box-sizing: border-box; width: 12px; height: 12px;
  border-radius: 50%; border: 2px solid ${light.background}; }
.vb-dark .vb-bus-dot { border-color: ${dark.background}; }

/* Bus sin señal: relleno mist, borde discontinuo ink y un reloj; el rótulo «Sin señal» va aparte. */
.vb-bus-stale { box-sizing: border-box; width: 30px; height: 30px; border-radius: 50%;
  background: ${Palette.mist}; border: 3px dashed ${Palette.ink}; display: flex; align-items: center; justify-content: center; }

/* Esquina inferior derecha libre de paneles flotantes: --vb-bottom-inset la fija la pantalla. */
.leaflet-bottom.leaflet-right { margin-bottom: var(--vb-bottom-inset, 0px); }

/* Ventana del marcador y controles de Leaflet con la paleta. */
.leaflet-popup-content-wrapper, .leaflet-popup-tip { background: ${light.noticeSurface}; color: ${light.text};
  border: 1.5px solid ${light.border}; box-shadow: ${shadow}; }
.vb-dark .leaflet-popup-content-wrapper, .vb-dark .leaflet-popup-tip { background: ${dark.background}; color: ${dark.text}; border-color: ${dark.border}; }
.vb-popup-sub { margin-top: 2px; font-size: 0.8125rem; }
.leaflet-bar a, .leaflet-bar a:hover { background-color: ${light.noticeSurface}; color: ${light.text}; border-bottom-color: ${light.border}; }
.leaflet-bar { border: 1.5px solid ${light.border}; box-shadow: ${shadow}; }
.vb-dark .leaflet-bar a, .vb-dark .leaflet-bar a:hover { background-color: ${dark.background}; color: ${dark.text}; border-bottom-color: ${dark.border}; }
.vb-dark .leaflet-bar { border-color: ${dark.border}; }
.leaflet-container .leaflet-control-attribution { background: ${light.noticeSurface}; color: ${light.text}; }
.leaflet-control-attribution a { color: ${light.text}; text-decoration: underline; }
.vb-dark .leaflet-control-attribution { background: ${dark.background}; color: ${dark.text}; }
.vb-dark .leaflet-control-attribution a { color: ${dark.text}; }
`;

export const BUS_ICON_SVG =
  '<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8 6v6"/><path d="M15 6v6"/><path d="M2 12h19.6"/><path d="M18 18h3s.5-1.7.8-2.8c.1-.4.2-.8.2-1.2 0-.4-.1-.8-.2-1.2l-1.4-5C20.1 6.8 19.1 6 18 6H4a2 2 0 0 0-2 2v10h3"/><circle cx="7" cy="18" r="2"/><path d="M9 18h5"/><circle cx="16" cy="18" r="2"/></svg>';

export const STALE_CLOCK_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="${Palette.ink}" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>`;
