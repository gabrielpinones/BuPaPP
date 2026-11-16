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

// Distancia en metros de un punto al tramo entre dos posiciones (C51: el
// radio de paso se mide contra el tramo, no contra un punto). Proyección
// equirectangular local: exacta a escala de ciudad y mucho más simple que
// la versión esférica.
export function segmentToPointM(from, to, point) {
  const radiusM = 6371000;
  const refLat = ((from.latitude + to.latitude) / 2) * (Math.PI / 180);
  const project = ({ latitude, longitude }) => ({
    x: longitude * (Math.PI / 180) * radiusM * Math.cos(refLat),
    y: latitude * (Math.PI / 180) * radiusM,
  });
  const a = project(from);
  const b = project(to);
  const p = project(point);

  const abx = b.x - a.x;
  const aby = b.y - a.y;
  const lengthSq = abx * abx + aby * aby;
  // Punto más cercano del tramo (acotado a sus extremos, C51).
  const t =
    lengthSq === 0
      ? 0
      : Math.max(0, Math.min(1, ((p.x - a.x) * abx + (p.y - a.y) * aby) / lengthSq));
  const closest = { x: a.x + t * abx, y: a.y + t * aby };
  return Math.hypot(p.x - closest.x, p.y - closest.y);
}
