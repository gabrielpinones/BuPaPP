import { Line, Linkage, Route, Trip } from '../../db/models/index.js';
import { notifyGuests, notifyUsers } from './service.js';

// Avisos que nacen de eventos del viaje (C55, C60, C81). Los eventos de
// advanceStopRequests y closeTripContext traen el linkageId; aquí se resuelve
// el dueño de la vinculación (cuenta o invitado). El id del dueño no viaja en
// el evento porque ese evento se publica a toda la sala trip:{id}.

async function notifyLinkageOwner(linkageId, notice) {
  const linkage = await Linkage.findByPk(linkageId);
  if (!linkage) return 0;
  if (linkage.userId !== null) return notifyUsers({ userIds: [linkage.userId], ...notice });
  return notifyGuests({ guestSessionIds: [linkage.guestSessionId], ...notice });
}

async function lineCodeOf(tripId) {
  const trip = await Trip.findByPk(tripId, {
    include: [{ model: Route, include: [{ model: Line, attributes: ['code'] }] }],
  });
  return trip?.Route?.Line?.code ?? '';
}

// STOP_NEXT (C81): el destino pasó a ser el siguiente paradero, ya sea porque
// la solicitud nació PRÓXIMA (C52) o porque el vehículo avanzó. Una vez por
// solicitud.
export async function notifyStopNext(events) {
  let created = 0;
  for (const event of events.filter((entry) => entry.status === 'NEXT')) {
    created += await notifyLinkageOwner(event.linkageId, {
      type: 'STOP_NEXT',
      message: `Tu paradero de destino, ${event.stop.name}, es el siguiente.`,
      payload: { requestId: event.requestId, stop: event.stop },
      relatedType: 'trip',
      relatedId: event.tripId,
      dedupKey: `STOP_NEXT:${event.requestId}`,
    });
  }
  return created;
}

// Fin anticipado o cancelación del viaje (C55, C60, ciclos de vida): solo
// avisa a los pasajeros con una solicitud abierta, que son los eventos CLOSED
// que devuelve closeTripContext. El término normal no avisa.
export async function notifyTripEnded(events, { kind }) {
  const closed = events.filter((entry) => entry.status === 'CLOSED');
  if (closed.length === 0) return 0;
  const lineCode = await lineCodeOf(closed[0].tripId);
  const line = lineCode ? `de la línea ${lineCode} ` : '';
  const isCancelled = kind === 'TRIP_CANCELLED';
  let created = 0;
  for (const event of closed) {
    created += await notifyLinkageOwner(event.linkageId, {
      type: kind,
      message: isCancelled
        ? `Se canceló el viaje ${line}en el que pediste parada en ${event.stop.name}.`
        : `El viaje ${line}finalizó antes de llegar a tu destino, ${event.stop.name}.`,
      payload: { requestId: event.requestId, stop: event.stop },
      relatedType: 'trip',
      relatedId: event.tripId,
      dedupKey: `${kind}:${event.tripId}`,
    });
  }
  return created;
}
