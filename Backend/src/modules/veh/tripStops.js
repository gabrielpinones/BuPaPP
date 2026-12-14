import { RouteStop, TripStop } from '../../db/models/index.js';

// Copia los paraderos del recorrido al viaje (C65: los viajes en curso no
// cambian cuando se edita el recorrido). Devuelve cuántos copió: 0 si el
// recorrido no tiene paraderos, y el llamador lanza su propio error.
export async function copyRouteStops(trip, transaction) {
  const routeStops = await RouteStop.findAll({
    where: { routeId: trip.routeId },
    order: [['stopOrder', 'ASC']],
    transaction,
  });
  if (routeStops.length === 0) return 0;
  await TripStop.bulkCreate(
    routeStops.map((routeStop) => ({
      tripId: trip.id,
      stopId: routeStop.stopId,
      stopOrder: routeStop.stopOrder,
    })),
    { transaction },
  );
  return routeStops.length;
}
