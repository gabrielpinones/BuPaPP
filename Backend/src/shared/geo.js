// Distancia en metros entre dos coordenadas (fórmula de Haversine).
// Se usa para los paraderos cercanos (C39) y en las fases de GPS.
export function haversineM(lat1, lon1, lat2, lon2) {
  const radiusM = 6371000;
  const toRad = (deg) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return 2 * radiusM * Math.asin(Math.sqrt(a));
}
