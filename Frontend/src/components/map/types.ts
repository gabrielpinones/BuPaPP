export interface MapMarker {
  id: string;
  kind: 'vehicle' | 'stop';
  lat: number;
  lng: number;
  title: string;
  subtitle?: string;
  color?: string;
}

export interface MapViewProps {
  markers?: MapMarker[];
  center?: { lat: number; lng: number };
  zoom?: number;
  onMarkerPress?: (marker: MapMarker) => void;
}

// Centro por defecto en Antofagasta.
export const DEFAULT_CENTER: { lat: number; lng: number } = {
  lat: -23.65,
  lng: -70.397,
};

export const DEFAULT_ZOOM = 14;
