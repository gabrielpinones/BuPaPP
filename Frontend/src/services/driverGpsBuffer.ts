export const GPS_BATCH_MAX = 100; // tope del backend por lote
export const GPS_BUFFER_MAX = 500;
// El backend rechaza el lote entero si una lectura trae accuracyM sobre 1000.
const ACCURACY_MAX_M = 1000;

export interface GpsReading {
  latitude: number;
  longitude: number;
  accuracy: number | null;
  timestamp: number;
}

export interface LocationPayload {
  latitude: number;
  longitude: number;
  accuracyM?: number;
  recordedAt: string;
}

export function toLocationPayload(reading: GpsReading): LocationPayload | null {
  const { latitude, longitude, accuracy, timestamp } = reading;
  if (accuracy !== null && accuracy > ACCURACY_MAX_M) return null;
  return {
    latitude,
    longitude,
    ...(accuracy !== null && accuracy > 0 ? { accuracyM: accuracy } : {}),
    recordedAt: new Date(timestamp).toISOString(),
  };
}

// Sin conexión el buffer no crece sin límite: se pierden las lecturas más viejas.
function keepNewest<T>(items: T[], max: number): T[] {
  return items.length > max ? items.slice(items.length - max) : items;
}

export function pushReading(
  buffer: LocationPayload[],
  payload: LocationPayload,
  max = GPS_BUFFER_MAX,
): LocationPayload[] {
  return keepNewest([...buffer, payload], max);
}

export function takeBatch(
  buffer: LocationPayload[],
  size = GPS_BATCH_MAX,
): { batch: LocationPayload[]; rest: LocationPayload[] } {
  return { batch: buffer.slice(0, size), rest: buffer.slice(size) };
}

// Un lote que no se pudo enviar vuelve al frente: es más viejo que lo recibido después.
export function requeue(
  buffer: LocationPayload[],
  batch: LocationPayload[],
  max = GPS_BUFFER_MAX,
): LocationPayload[] {
  return keepNewest([...batch, ...buffer], max);
}
