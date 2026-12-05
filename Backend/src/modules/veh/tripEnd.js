import { Route, Trip } from '../../db/models/index.js';
import { publishTripEnded } from '../../realtime/index.js';
import { closeTripContext, publishRequestEvents } from '../via/stopRequestLifecycle.js';
import { notifyTripEnded } from '../ntf/events.js';

// Fin de un viaje en curso, dentro de la transacción del llamador: el UPDATE
// condicional a FINISHED y el cierre de vínculos y solicitudes (TRIP_FINISHED).
// Devuelve null si el viaje ya no estaba en curso; el llamador decide si eso
// es un 409 o se salta.
export async function finishInProgressTrip(tripId, fields, transaction) {
  const [finished] = await Trip.update(
    { status: 'FINISHED', ...fields },
    { where: { id: tripId, status: 'IN_PROGRESS' }, transaction },
  );
  if (finished === 0) return null;
  const closed = await closeTripContext({ tripId, reason: 'TRIP_FINISHED', transaction });
  return closed.events;
}

// Publica trip:ended para un viaje finalizado o cancelado, para que los mapas
// quiten el vehículo. Si el viaje no existe o sigue abierto, no emite nada.
export async function announceTripEnded(tripId) {
  const trip = await Trip.findByPk(tripId, {
    attributes: ['id', 'status', 'endReason', 'cancelReason', 'actualEnd'],
    include: [{ model: Route, required: true, attributes: ['lineId'] }],
  });
  if (!trip || !['FINISHED', 'CANCELLED'].includes(trip.status)) return;
  publishTripEnded({
    tripId: trip.id,
    lineId: trip.Route.lineId,
    status: trip.status,
    endReason: trip.endReason ?? trip.cancelReason ?? null,
    endedAt: trip.actualEnd,
  });
}

// Efectos tras el commit, en este orden: eventos de solicitud a la sala,
// trip:ended y, con notifyKind, el aviso a los pasajeros con solicitud.
export async function publishTripEnd({ tripId, events, announce = true, notifyKind = null }) {
  publishRequestEvents(events);
  if (announce) await announceTripEnded(tripId);
  if (notifyKind) await notifyTripEnded(events, { kind: notifyKind });
}
