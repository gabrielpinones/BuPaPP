import type * as Leaflet from 'leaflet';
import type * as ReactLeaflet from 'react-leaflet';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { Palette } from '@/constants/theme';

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

interface LoadedMapModules {
  MapContainer: typeof ReactLeaflet.MapContainer;
  TileLayer: typeof ReactLeaflet.TileLayer;
  Marker: typeof ReactLeaflet.Marker;
  Popup: typeof ReactLeaflet.Popup;
  Polyline: typeof ReactLeaflet.Polyline;
  Tooltip: typeof ReactLeaflet.Tooltip;
  L: typeof Leaflet;
  stopIcon: Leaflet.DivIcon;
}

type LeafletImport = typeof Leaflet & { default?: typeof Leaflet };

const COLOR_PATTERN = /^(#[0-9a-fA-F]{3,8}|[a-zA-Z]+|rgba?\([\d,\s.%]+\))$/;

<<<<<<< HEAD
=======
const runDeclutter = new Function('root', DECLUTTER_JS + '\nvbDeclutter(root);') as (
  root: HTMLElement,
) => void;

>>>>>>> origin/front/pasajero
function sanitizeColor(color: string | undefined, fallback: string): string {
  if (!color) return fallback;
  const trimmed = color.trim();
  return COLOR_PATTERN.test(trimmed) ? trimmed : fallback;
}

<<<<<<< HEAD
=======
function clampLabelPriority(priority: number | undefined): number {
  if (typeof priority !== 'number' || !Number.isFinite(priority)) return 0;
  return Math.max(0, Math.min(9, Math.round(priority)));
}

>>>>>>> origin/front/pasajero
export default function MapView({
  markers = EMPTY_MARKERS,
  polylines = EMPTY_POLYLINES,
  fitToPolylines = false,
  center = DEFAULT_CENTER,
  zoom = DEFAULT_ZOOM,
  onMarkerPress,
  dark = false,
}: MapViewProps) {
  // Color de trazo y de vehículo cuando los datos no traen uno: texto del tema.
  const fallbackColor = dark ? Palette.smoke : Palette.ink;
  const [mapModules, setMapModules] = useState<LoadedMapModules | null>(null);
  const mapRef = useRef<Leaflet.Map | null>(null);
  // El mapa se crea después del primer render; se guarda también en estado para reaccionar.
  const [mapInstance, setMapInstance] = useState<Leaflet.Map | null>(null);
  const attachMap = useCallback((map: Leaflet.Map | null) => {
    mapRef.current = map;
    setMapInstance(map);
  }, []);

  // Carga perezosa de Leaflet y su hoja de estilos solo en web.
  useEffect(() => {
    let active = true;

    async function loadMap() {
      try {
        if (!document.getElementById('leaflet-css')) {
          const link = document.createElement('link');
          link.id = 'leaflet-css';
          link.rel = 'stylesheet';
          link.href = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.css';
          document.head.appendChild(link);
        }

        if (!document.getElementById('voybus-map-css')) {
          const style = document.createElement('style');
          style.id = 'voybus-map-css';
          style.textContent = MAP_CSS;
          document.head.appendChild(style);
        }

        const [reactLeaflet, leafletModule] = await Promise.all([
          import('react-leaflet'),
          import('leaflet'),
        ]);

        const leafletImport = leafletModule as LeafletImport;
        const L = leafletImport.default ?? leafletImport;

        const stopIcon = L.divIcon({
          className: '',
          html: '<div class="vb-stop"></div>',
          iconSize: [20, 20],
          iconAnchor: [10, 10],
        });

        if (active) {
          setMapModules({
            MapContainer: reactLeaflet.MapContainer,
            TileLayer: reactLeaflet.TileLayer,
            Marker: reactLeaflet.Marker,
            Popup: reactLeaflet.Popup,
            Polyline: reactLeaflet.Polyline,
            Tooltip: reactLeaflet.Tooltip,
            L,
            stopIcon,
          });
        }
      } catch (error) {
        console.error('Error al cargar Leaflet:', error);
      }
    }

    void loadMap();

    return () => {
      active = false;
    };
  }, []);

  // Actualiza la vista del mapa cuando cambian centro o zoom.
  useEffect(() => {
    mapRef.current?.setView([center.lat, center.lng], zoom);
  }, [center.lat, center.lng, zoom]);

  // Encuadra los recorridos cuando se pide y hay puntos.
  useEffect(() => {
    if (!fitToPolylines || !mapInstance || !mapModules) return;
    const points = polylines.flatMap((line) => line.coords);
    if (points.length < 2) return;
    mapInstance.fitBounds(mapModules.L.latLngBounds(points), { padding: [24, 24] });
  }, [fitToPolylines, polylines, mapInstance, mapModules]);

  // Teselas invertidas y clase oscura en el contenedor (por DOM: React pisaría las clases de Leaflet).
  useEffect(() => {
    if (!mapInstance) return;
    const tilePane = mapInstance.getPane('tilePane');
    if (tilePane) tilePane.style.filter = dark ? TILE_DARK_FILTER : '';
    mapInstance.getContainer().classList.toggle(MAP_DARK_CLASS, dark);
  }, [mapInstance, dark]);

<<<<<<< HEAD
  // Los rótulos de paradero aparecen desde LABEL_MIN_ZOOM.
  useEffect(() => {
    if (!mapInstance) return;
    const container = mapInstance.getContainer();
    const sync = () =>
      container.classList.toggle(MAP_ZOOM_LABELS_CLASS, mapInstance.getZoom() >= LABEL_MIN_ZOOM);
    sync();
    mapInstance.on('zoomend', sync);
    return () => {
      mapInstance.off('zoomend', sync);
    };
  }, [mapInstance]);
=======
  const declutterRafRef = useRef<number | null>(null);
  const scheduleDeclutter = useCallback((map: Leaflet.Map) => {
    if (declutterRafRef.current !== null) return;
    declutterRafRef.current = window.requestAnimationFrame(() => {
      declutterRafRef.current = null;
      runDeclutter(map.getContainer());
    });
  }, []);

  // Los rótulos de paradero aparecen desde LABEL_MIN_ZOOM y se ocultan si se solapan.
  useEffect(() => {
    if (!mapInstance) return;
    const container = mapInstance.getContainer();
    const onDeclutter = () => scheduleDeclutter(mapInstance);
    const onZoomEnd = () => {
      container.classList.toggle(MAP_ZOOM_LABELS_CLASS, mapInstance.getZoom() >= LABEL_MIN_ZOOM);
      scheduleDeclutter(mapInstance);
    };
    onZoomEnd();
    mapInstance.on('zoomend', onZoomEnd);
    mapInstance.on('moveend', onDeclutter);
    mapInstance.on('resize', onDeclutter);
    return () => {
      mapInstance.off('zoomend', onZoomEnd);
      mapInstance.off('moveend', onDeclutter);
      mapInstance.off('resize', onDeclutter);
      if (declutterRafRef.current !== null) {
        window.cancelAnimationFrame(declutterRafRef.current);
        declutterRafRef.current = null;
      }
    };
  }, [mapInstance, scheduleDeclutter]);

  // react-leaflet monta los tooltips después del render; el rAF espera a que existan en el DOM.
  useEffect(() => {
    if (!mapInstance) return;
    scheduleDeclutter(mapInstance);
    return () => {
      if (declutterRafRef.current !== null) {
        window.cancelAnimationFrame(declutterRafRef.current);
        declutterRafRef.current = null;
      }
    };
  }, [mapInstance, markers, dark, scheduleDeclutter]);
>>>>>>> origin/front/pasajero

  // Construye y reutiliza los íconos según tipo y color del marcador.
  const iconsByMarkerId = useMemo(() => {
    const result = new Map<string, Leaflet.DivIcon>();
    if (!mapModules) return result;

    const vehicleIconCache = new Map<string, Leaflet.DivIcon>();
    for (const marker of markers) {
      if (marker.kind === 'stop') {
        result.set(marker.id, mapModules.stopIcon);
        continue;
      }

      if (marker.stale) {
        let staleIcon = vehicleIconCache.get('stale');
        if (!staleIcon) {
          staleIcon = mapModules.L.divIcon({
            className: '',
            html: `<div class="vb-bus-stale">${STALE_CLOCK_SVG}</div>`,
            iconSize: [30, 30],
            iconAnchor: [15, 15],
          });
          vehicleIconCache.set('stale', staleIcon);
        }
        result.set(marker.id, staleIcon);
        continue;
      }

<<<<<<< HEAD
      const bg = sanitizeColor(marker.color, fallbackColor);
      let icon = vehicleIconCache.get(bg);
      if (!icon) {
        icon = mapModules.L.divIcon({
          className: '',
          html: `<div style="width:30px;height:30px;border-radius:50%;background:${bg};border:3px solid ${Palette.smoke};box-shadow:0 2px 6px ${Palette.ink}55;display:flex;align-items:center;justify-content:center;color:${Palette.smoke};font-size:15px;">🚌</div>`,
          iconSize: [30, 30],
          iconAnchor: [15, 15],
        });
        vehicleIconCache.set(bg, icon);
=======
      const dotColor = sanitizeColor(marker.color, fallbackColor);
      let icon = vehicleIconCache.get(dotColor);
      if (!icon) {
        icon = mapModules.L.divIcon({
          className: '',
          html: `<div class="vb-bus">${BUS_ICON_SVG}<span class="vb-bus-dot" style="background:${dotColor}"></span></div>`,
          iconSize: [30, 30],
          iconAnchor: [15, 15],
        });
        vehicleIconCache.set(dotColor, icon);
>>>>>>> origin/front/pasajero
      }
      result.set(marker.id, icon);
    }
    return result;
  }, [mapModules, markers, fallbackColor]);

  if (!mapModules) {
    return null;
  }

  const { MapContainer, TileLayer, Marker, Popup, Polyline, Tooltip, stopIcon } = mapModules;

  return (
    <MapContainer
      ref={attachMap}
      center={[center.lat, center.lng]}
      zoom={zoom}
      scrollWheelZoom
      // zIndex 0 aísla los panes de Leaflet (z-index 400+): lo que se dibuje encima del mapa queda por delante.
      style={{ width: '100%', height: '100%', zIndex: 0 }}
    >
      <TileLayer
        attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
        url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
      />

      {polylines.map((line) => (
        <Polyline
          key={line.id}
          positions={line.coords}
          pathOptions={{ color: sanitizeColor(line.color, fallbackColor), weight: 5, opacity: 0.85 }}
        />
      ))}

<<<<<<< HEAD
      {markers.map((marker) => (
        <Marker
          key={marker.id}
          position={[marker.lat, marker.lng]}
          icon={iconsByMarkerId.get(marker.id) ?? stopIcon}
          eventHandlers={
            onMarkerPress
              ? {
                  click: () => onMarkerPress(marker),
                }
              : undefined
          }
        >
          <Popup>
            <div>
              <strong>{marker.title}</strong>
              {marker.subtitle ? <div className="vb-popup-sub">{marker.subtitle}</div> : null}
              {marker.kind === 'vehicle' && marker.stale ? (
                <div className="vb-popup-sub">Sin señal</div>
              ) : null}
            </div>
          </Popup>
          {marker.kind === 'stop' && marker.label ? (
            <Tooltip
              key={marker.labelAlways ? 'fijo' : 'zoom'}
              permanent
              direction="right"
              offset={[12, 0]}
              className={marker.labelAlways ? 'vb-label vb-label--always' : 'vb-label'}
            >
              {marker.label}
            </Tooltip>
          ) : null}
          {marker.kind === 'vehicle' && marker.stale ? (
            <Tooltip permanent direction="right" offset={[18, 0]} className="vb-label vb-label--always">
              Sin señal
            </Tooltip>
          ) : null}
        </Marker>
      ))}
=======
      {markers.map((marker) => {
        const prio = clampLabelPriority(marker.labelPriority);
        return (
          <Marker
            key={marker.id}
            position={[marker.lat, marker.lng]}
            icon={iconsByMarkerId.get(marker.id) ?? stopIcon}
            eventHandlers={
              onMarkerPress
                ? {
                    click: () => onMarkerPress(marker),
                  }
                : undefined
            }
          >
            <Popup>
              <div>
                <strong>{marker.title}</strong>
                {marker.subtitle ? <div className="vb-popup-sub">{marker.subtitle}</div> : null}
                {marker.kind === 'vehicle' && marker.stale ? (
                  <div className="vb-popup-sub">Sin señal</div>
                ) : null}
              </div>
            </Popup>
            {marker.kind === 'stop' && marker.label ? (
              <Tooltip
                key={`${marker.labelAlways ? 'fijo' : 'zoom'}-${prio}`}
                permanent
                direction="right"
                offset={[12, 0]}
                className={`${marker.labelAlways ? 'vb-label vb-label--always' : 'vb-label'} vb-prio-${prio}`}
              >
                {marker.label}
              </Tooltip>
            ) : null}
            {marker.kind === 'vehicle' && marker.stale ? (
              <Tooltip
                permanent
                direction="right"
                offset={[18, 0]}
                className="vb-label vb-label--always vb-prio-9"
              >
                Sin señal
              </Tooltip>
            ) : null}
          </Marker>
        );
      })}
>>>>>>> origin/front/pasajero
    </MapContainer>
  );
}
