import { Op } from 'sequelize';
import { Line, Route, RouteStop, Stop } from '../../db/models/index.js';
import { STOPS_NEAR_RADIUS_DEFAULT_M } from '../../config/constants.js';
import { NotFoundError } from '../../shared/errors.js';
import { haversineM } from '../../shared/geo.js';
import { normalizeSearchText } from './search.service.js';

// Paraderos (RED-02, C39, C40): se consultan sin sesión; los desactivados se
// ocultan del mapa y de la búsqueda. Se filtran por área visible (bbox) o por
// cercanía a un punto; la ubicación del pasajero es opcional y no se guarda.

function serializeStop(stop, extra = {}) {
  return {
    id: stop.id,
    code: stop.code,
    name: stop.name,
    latitude: stop.latitude,
    longitude: stop.longitude,
    ...extra,
  };
}

// includeInactive es para el admin: entrega también los desactivados, con isActive.
export async function listStops({ bbox, near, radiusM, q, includeInactive = false }) {
  const where = includeInactive ? {} : { isActive: true };
  if (q) {
    // Coincidencia parcial sobre search_text, que está normalizado (minúsculas y
    // sin tildes, C38): el texto buscado se normaliza igual, porque LIKE solo
    // ignora mayúsculas en SQLite. Se quitan los comodines.
    const term = `%${normalizeSearchText(q).replace(/[%_]/g, '')}%`;
    where.searchText = { [Op.like]: term };
  }
  if (bbox) {
    const [minLon, minLat, maxLon, maxLat] = bbox.split(',').map(Number);
    where.latitude = { [Op.between]: [minLat, maxLat] };
    where.longitude = { [Op.between]: [minLon, maxLon] };
  }

  let stops = await Stop.findAll({ where, order: [['code', 'ASC']] });

  if (near) {
    const [lat, lon] = near.split(',').map(Number);
    const maxDistanceM = radiusM ?? STOPS_NEAR_RADIUS_DEFAULT_M;
    stops = stops
      .map((stop) => ({
        stop,
        distanceM: Math.round(haversineM(lat, lon, stop.latitude, stop.longitude)),
      }))
      .filter((entry) => entry.distanceM <= maxDistanceM)
      .sort((a, b) => a.distanceM - b.distanceM);
    return stops.map((entry) => serializeStop(entry.stop, { distanceM: entry.distanceM }));
  }

  return stops.map((stop) =>
    serializeStop(stop, includeInactive ? { isActive: stop.isActive } : {}),
  );
}

// Detalle con las líneas que pasan por el paradero y sus sentidos (RED-02).
export async function getStop(id) {
  const stop = await Stop.findByPk(id);
  if (!stop) throw new NotFoundError('El paradero no existe');

  const routeStops = await RouteStop.findAll({
    where: { stopId: stop.id },
    include: [
      {
        model: Route,
        where: { isActive: true },
        include: [{ model: Line, where: { status: ['ACTIVE', 'SUSPENDED'] } }],
      },
    ],
  });

  const lines = routeStops
    .filter((routeStop) => routeStop.Route && routeStop.Route.Line)
    .map((routeStop) => ({
      lineId: routeStop.Route.Line.id,
      code: routeStop.Route.Line.code,
      name: routeStop.Route.Line.name,
      color: routeStop.Route.Line.color,
      direction: routeStop.Route.direction,
      routeId: routeStop.Route.id,
    }))
    .sort((a, b) => a.code.localeCompare(b.code) || a.direction.localeCompare(b.direction));

  return serializeStop(stop, { isActive: stop.isActive, lines });
}
