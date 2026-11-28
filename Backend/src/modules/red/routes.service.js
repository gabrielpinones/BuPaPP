import { Route, RouteStop, Stop } from '../../db/models/index.js';
import { AppError, ConflictError, NotFoundError } from '../../shared/errors.js';
import { getRoutingProvider } from '../../routing/provider.js';

// Trazado de recorridos (C35): calcula la geometría por las calles con el
// RoutingProvider y guarda geometría, distancia y duración. Si el cálculo
// falla, el recorrido queda FAILED y no se usa en nuevas asignaciones hasta
// recalcularlo; sin proveedor configurado la geometría se queda PENDING.

export async function recalculateRoute(routeId, provider = getRoutingProvider()) {
  const route = await Route.findByPk(routeId);
  if (!route) throw new NotFoundError('El recorrido no existe');

  const routeStops = await RouteStop.findAll({
    where: { routeId: route.id },
    include: [{ model: Stop }],
    order: [['stopOrder', 'ASC']],
  });
  if (routeStops.length < 2) {
    throw new ConflictError('El recorrido necesita al menos 2 paraderos para calcular el trazado');
  }

  const waypoints = routeStops.map((routeStop) => [
    routeStop.Stop.longitude,
    routeStop.Stop.latitude,
  ]);

  let result;
  try {
    result = await provider.directions(waypoints);
  } catch (err) {
    if (err instanceof AppError && err.code === 'ORS_NOT_CONFIGURED') throw err;
    route.geometryStatus = 'FAILED';
    await route.save();
    throw new AppError(502, 'ROUTING_FAILED', 'No se pudo calcular el trazado; inténtalo de nuevo');
  }

  route.geometry = result.geometry;
  route.distanceM = result.distanceM;
  route.estimatedDurationS = result.estimatedDurationS;
  route.geometryStatus = 'READY';
  await route.save();

  return {
    id: route.id,
    lineId: route.lineId,
    direction: route.direction,
    geometryStatus: route.geometryStatus,
    geometry: route.geometry,
    distanceM: route.distanceM,
    estimatedDurationS: route.estimatedDurationS,
  };
}
