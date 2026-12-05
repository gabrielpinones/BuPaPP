import { routeToCoords, type LineRoute, type Stop } from '@/services/networkService';

import type { MapMarker, MapPolyline } from './types';

// El id `stop-<id>` lo lee viaje/index para saber qué paradero se tocó.
export function stopMarker(
  stop: Pick<Stop, 'id' | 'code' | 'name' | 'latitude' | 'longitude'>,
  labelAlways: boolean,
  labelPriority?: number,
): MapMarker {
  return {
    id: `stop-${stop.id}`,
    kind: 'stop',
    lat: stop.latitude,
    lng: stop.longitude,
    title: stop.name,
    subtitle: stop.code,
    label: stop.name,
    labelAlways,
    ...(labelPriority !== undefined ? { labelPriority } : {}),
  };
}

export function vehicleMarker(
  id: string,
  position: { latitude: number; longitude: number; stale: boolean },
  title: string,
  subtitle: string,
  color: string | undefined,
): MapMarker {
  return {
    id,
    kind: 'vehicle',
    lat: position.latitude,
    lng: position.longitude,
    title,
    subtitle,
    color,
    stale: position.stale,
  };
}

// Vacío si el recorrido tiene menos de 2 puntos: no se puede trazar.
export function routePolyline(
  id: string,
  route: Pick<LineRoute, 'geometry' | 'stops'>,
  color: string | undefined,
): MapPolyline[] {
  const coords = routeToCoords(route);
  return coords.length >= 2 ? [{ id, coords, color }] : [];
}
