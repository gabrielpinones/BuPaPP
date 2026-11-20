import type * as Leaflet from 'leaflet';
import type * as ReactLeaflet from 'react-leaflet';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import {
  DEFAULT_CENTER,
  DEFAULT_ZOOM,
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
  L: typeof Leaflet;
  stopIcon: Leaflet.DivIcon;
}

type LeafletImport = typeof Leaflet & { default?: typeof Leaflet };

const COLOR_PATTERN = /^(#[0-9a-fA-F]{3,8}|[a-zA-Z]+|rgba?\([\d,\s.%]+\))$/;

function sanitizeColor(color: string | undefined, fallback: string): string {
  if (!color) return fallback;
  const trimmed = color.trim();
  return COLOR_PATTERN.test(trimmed) ? trimmed : fallback;
}

export default function MapView({
  markers = EMPTY_MARKERS,
  polylines = EMPTY_POLYLINES,
  fitToPolylines = false,
  center = DEFAULT_CENTER,
  zoom = DEFAULT_ZOOM,
  onMarkerPress,
}: MapViewProps) {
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

        const [reactLeaflet, leafletModule] = await Promise.all([
          import('react-leaflet'),
          import('leaflet'),
        ]);

        const leafletImport = leafletModule as LeafletImport;
        const L = leafletImport.default ?? leafletImport;

        const stopIcon = L.divIcon({
          className: '',
          html: '<div style="width:16px;height:16px;border-radius:50%;background:#B7CBD3;border:3px solid #3F464D;box-shadow:0 2px 5px #0005;"></div>',
          iconSize: [16, 16],
          iconAnchor: [8, 8],
        });

        if (active) {
          setMapModules({
            MapContainer: reactLeaflet.MapContainer,
            TileLayer: reactLeaflet.TileLayer,
            Marker: reactLeaflet.Marker,
            Popup: reactLeaflet.Popup,
            Polyline: reactLeaflet.Polyline,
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

      const bg = sanitizeColor(marker.color, '#3F464D');
      let icon = vehicleIconCache.get(bg);
      if (!icon) {
        icon = mapModules.L.divIcon({
          className: '',
          html: `<div style="width:30px;height:30px;border-radius:50%;background:${bg};border:3px solid white;box-shadow:0 2px 6px #0005;display:flex;align-items:center;justify-content:center;color:white;font-size:15px;">🚌</div>`,
          iconSize: [30, 30],
          iconAnchor: [15, 15],
        });
        vehicleIconCache.set(bg, icon);
      }
      result.set(marker.id, icon);
    }
    return result;
  }, [mapModules, markers]);

  if (!mapModules) {
    return null;
  }

  const { MapContainer, TileLayer, Marker, Popup, Polyline, stopIcon } = mapModules;

  return (
    <MapContainer
      ref={attachMap}
      center={[center.lat, center.lng]}
      zoom={zoom}
      scrollWheelZoom
      style={{ width: '100%', height: '100%' }}
    >
      <TileLayer
        attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
        url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
      />

      {polylines.map((line) => (
        <Polyline
          key={line.id}
          positions={line.coords}
          pathOptions={{ color: sanitizeColor(line.color, '#3F464D'), weight: 5, opacity: 0.85 }}
        />
      ))}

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
              {marker.subtitle ? (
                <div style={{ marginTop: 2, fontSize: 12, color: '#526C76' }}>
                  {marker.subtitle}
                </div>
              ) : null}
            </div>
          </Popup>
        </Marker>
      ))}
    </MapContainer>
  );
}
