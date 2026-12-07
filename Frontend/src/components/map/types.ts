export interface MapMarker {
  id: string;
  kind: 'vehicle' | 'stop';
  lat: number;
  lng: number;
  title: string;
  subtitle?: string;
  color?: string;
  // Nombre del paradero, rótulo fijo junto al punto (solo con kind === 'stop').
  // Se muestra desde LABEL_MIN_ZOOM.
  label?: string;
  // Muestra el rótulo siempre, aunque el zoom sea menor (paradero seleccionado
  // o paraderos de la línea abierta; lo marca quien arma los marcadores).
  labelAlways?: boolean;
  // Prioridad cuando dos rótulos se tapan (mayor gana; 0 por defecto).
  labelPriority?: number;
  // Vehículo sin señal (solo con kind === 'vehicle'): se dibuja distinto, con reloj y rótulo «Sin señal».
  stale?: boolean;
}

// Trazo de un recorrido; coords en orden [lat, lng].
export interface MapPolyline {
  id: string;
  coords: [number, number][];
  color?: string;
}

export interface MapViewProps {
  markers?: MapMarker[];
  polylines?: MapPolyline[];
  // Si es true, el mapa encuadra los trazos cada vez que cambian.
  fitToPolylines?: boolean;
  center?: { lat: number; lng: number };
  zoom?: number;
  onMarkerPress?: (marker: MapMarker) => void;
  // Tema oscuro: invierte las teselas y usa los colores oscuros de la paleta.
  // Los marcadores y los trazos no se invierten. Sin esta prop se usa el tema claro.
  dark?: boolean;
  // Alto en px que tapa algo flotante sobre el borde inferior del mapa: los controles de la
  // esquina inferior derecha (zoom y atribución) se suben ese tanto.
  bottomInset?: number;
}

// Zoom desde el que se muestran los rótulos de los paraderos.
export const LABEL_MIN_ZOOM = 15;

// Centro por defecto en Antofagasta.
export const DEFAULT_CENTER: { lat: number; lng: number } = {
  lat: -23.65,
  lng: -70.397,
};

export const DEFAULT_ZOOM = 14;
