import { Op } from 'sequelize';
import { Linkage, Stop, StopRequest, TripStop } from '../../db/models/index.js';
import { publishToTripRoom } from '../../realtime/index.js';

// Máquina de estados de las solicitudes de parada (sección «Ciclos de vida»
// del README). closeTripContext y advanceStopRequests corren dentro de la
// transacción del llamador y devuelven los eventos para publicarlos tras el
// commit con publishRequestEvents.

// La solicitud debe venir con su Stop incluido.
export function requestEvent(tripId, request, status, closeReason) {
  return {
    tripId,
    requestId: request.id,
    linkageId: request.linkageId,
    status,
    ...(closeReason ? { closeReason } : {}),
    stop: { code: request.Stop.code, name: request.Stop.name },
  };
}

export function publishRequestEvents(events) {
  for (const event of events) {
    publishToTripRoom(event.tripId, 'request:status', event);
  }
}

// Escribe la transición solo si la solicitud sigue en `fromStatus` (por
// defecto el estado leído: el pasajero puede cancelarla entre la lectura y la
// escritura, C48). Devuelve false si otra escritura se adelantó; entonces no
// se emite su evento.
async function moveRequest(request, values, transaction, fromStatus = request.status) {
  const [updated] = await StopRequest.update(values, {
    where: { id: request.id, status: fromStatus },
    transaction,
  });
  if (updated === 0) return false;
  request.set(values);
  return true;
}

// Cierra el contexto VIA de un viaje que termina o se cancela (ciclos de
// vida): las vinculaciones activas quedan con endReason TRIP_FINISHED o
// TRIP_CANCELLED y las solicitudes abiertas con el mismo closeReason. Corre
// dentro de la transacción del evento (cierre de viaje y desvinculación);
// devuelve los eventos para publicarlos tras el commit, como
// advanceStopRequests. Con linkageId cierra solo esa vinculación (UNLINKED).
export async function closeTripContext({ tripId, reason, linkageId, transaction }) {
  const closedAt = new Date();
  const linkages = await Linkage.findAll({
    where: { tripId, unlinkedAt: null, ...(linkageId ? { id: linkageId } : {}) },
    transaction,
  });
  const events = [];
  for (const linkage of linkages) {
    await linkage.update({ unlinkedAt: closedAt, endReason: reason }, { transaction });
    const open = await StopRequest.findAll({
      where: { linkageId: linkage.id, status: { [Op.ne]: 'CLOSED' } },
      include: [{ model: Stop }],
      transaction,
    });
    for (const request of open) {
      const closed = { status: 'CLOSED', closeReason: reason, closedAt };
      // Toda solicitud abierta se cierra aunque un lote de GPS la haya pasado a NEXT entretanto.
      if (!(await moveRequest(request, closed, transaction, { [Op.ne]: 'CLOSED' }))) continue;
      events.push(requestEvent(tripId, request, 'CLOSED', reason));
    }
  }
  return { closedAt, events };
}

// Transiciones de las solicitudes al procesar un lote de GPS (ciclos de
// vida): cierre por paradero superado o saltado, y paso a PRÓXIMA cuando el
// destino pasa a ser el siguiente paradero. Corre dentro de la transacción
// del lote; devuelve los eventos para publicarlos tras el commit.
export async function advanceStopRequests({ tripId, transaction }) {
  const tripStops = await TripStop.findAll({
    where: { tripId },
    order: [['stopOrder', 'ASC']],
    transaction,
  });
  const nextPending = tripStops.find((tripStop) => tripStop.passStatus === 'PENDING') ?? null;
  const requests = await StopRequest.findAll({
    where: { status: { [Op.in]: ['SENT', 'NEXT'] } },
    include: [
      { model: Linkage, required: true, where: { tripId, unlinkedAt: null } },
      { model: Stop },
    ],
    transaction,
  });

  const events = [];
  const now = new Date();
  for (const request of requests) {
    const destination = tripStops.find((tripStop) => tripStop.stopId === request.stopId);
    if (!destination) continue;
    if (destination.passStatus === 'PASSED' || destination.passStatus === 'UNREGISTERED') {
      // El vehículo superó el destino (o lo saltó sin registro): la
      // solicitud se cierra; no existe un estado «atendida» (VIA-03).
      const closeReason = destination.passStatus === 'PASSED' ? 'STOP_PASSED' : 'UNREGISTERED_PASS';
      const closed = { status: 'CLOSED', closeReason, closedAt: now };
      if (!(await moveRequest(request, closed, transaction))) continue;
      events.push(requestEvent(tripId, request, 'CLOSED', closeReason));
    } else if (
      request.status === 'SENT' &&
      nextPending !== null &&
      nextPending.stopId === request.stopId
    ) {
      if (!(await moveRequest(request, { status: 'NEXT' }, transaction))) continue;
      events.push(requestEvent(tripId, request, 'NEXT'));
    }
  }
  return events;
}
