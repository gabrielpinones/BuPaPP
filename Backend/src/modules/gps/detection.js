import { GPS_ACCURACY_MAX_M, GPS_CLOCK_SKEW_SECONDS } from '../../config/constants.js';
import { segmentToPointM } from '../../shared/geo.js';

// Detección de paraderos superados (C03, C51), función pura para poder
// probarla sin base de datos. Entrada: lecturas ya filtradas por precisión,
// ordenadas por hora, y los paraderos pendientes del viaje en orden.
// Reglas del documento:
// - el paso se mide contra el tramo entre dos lecturas consecutivas
//   separadas por 30 s o menos (stale_location_seconds);
// - un paradero queda PASSED cuando el tramo entra en el radio;
// - si el vehículo alcanza un paradero posterior con uno anterior aún
//   PENDING, los anteriores quedan UNREGISTERED (sin registro) para la
//   revisión del admin, no como superados.

export function detectPasses({ readings, pendingStops, radiusM, maxSegmentSeconds }) {
  const passed = [];
  const segments = [];
  for (let i = 1; i < readings.length; i += 1) {
    const from = readings[i - 1];
    const to = readings[i];
    const seconds = (to.recordedAt.getTime() - from.recordedAt.getTime()) / 1000;
    if (seconds < 0 || seconds > maxSegmentSeconds) continue;
    segments.push({ from, to, at: to.recordedAt });
  }

  for (const segment of segments) {
    for (const stop of pendingStops) {
      if (stop.done) continue;
      const distance = segmentToPointM(segment.from, segment.to, {
        latitude: stop.latitude,
        longitude: stop.longitude,
      });
      if (distance <= radiusM) {
        stop.done = true;
        passed.push({ tripStopId: stop.tripStopId, passedAt: segment.at });
      }
    }
  }

  // Respetar el orden: lo pendiente antes del último superado fue saltado.
  let lastPassedIndex = -1;
  pendingStops.forEach((stop, index) => {
    if (stop.done) lastPassedIndex = Math.max(lastPassedIndex, index);
  });
  const unregistered = [];
  pendingStops.forEach((stop, index) => {
    if (!stop.done && index < lastPassedIndex) unregistered.push({ tripStopId: stop.tripStopId });
  });

  return { passed, unregistered };
}

// Distancia mínima (m) de un punto a una polilínea GeoJSON (coordenadas [lon, lat]).
export function distanceToLineM(coordinates, point) {
  let minDistance = Infinity;
  for (let index = 1; index < coordinates.length; index += 1) {
    const from = { latitude: coordinates[index - 1][1], longitude: coordinates[index - 1][0] };
    const to = { latitude: coordinates[index][1], longitude: coordinates[index][0] };
    minDistance = Math.min(minDistance, segmentToPointM(from, to, point));
  }
  return minDistance;
}

// Lecturas del lote ordenadas por hora, sin las futuras ni las imprecisas.
// Una hora futura (reloj del teléfono mal puesto, o falseada) fijaría la última
// señal del viaje por delante del reloj: la posición dejaría de avanzar hasta
// alcanzarla y la pérdida de señal no se detectaría. Se descarta como las
// lecturas imprecisas, y la respuesta lo cuenta para que la app avise de la hora.
export function filterReadings(locations, nowMs) {
  const readings = locations
    .map((location) => ({ ...location, recordedAt: new Date(location.recordedAt) }))
    .sort((a, b) => a.recordedAt - b.recordedAt);
  const latestAllowed = nowMs + GPS_CLOCK_SKEW_SECONDS * 1000;
  const notFuture = readings.filter((reading) => reading.recordedAt.getTime() <= latestAllowed);
  const kept = notFuture.filter(
    (reading) => !reading.accuracyM || reading.accuracyM <= GPS_ACCURACY_MAX_M,
  );
  return {
    kept,
    discardedAccuracy: notFuture.length - kept.length,
    discardedFuture: readings.length - notFuture.length,
  };
}
