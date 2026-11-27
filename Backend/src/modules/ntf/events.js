import { FavoriteLine, Line, Linkage, Route, Shift, Trip, User } from '../../db/models/index.js';
import { toBusinessZone } from '../../shared/time.js';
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
// solicitud. El texto lo aprobó el cliente: paradero y línea del viaje.
export async function notifyStopNext(events) {
  let created = 0;
  const lineCodes = new Map();
  for (const event of events.filter((entry) => entry.status === 'NEXT')) {
    if (!lineCodes.has(event.tripId)) lineCodes.set(event.tripId, await lineCodeOf(event.tripId));
    const lineCode = lineCodes.get(event.tripId);
    const line = lineCode ? ` (línea ${lineCode})` : '';
    created += await notifyLinkageOwner(event.linkageId, {
      type: 'STOP_NEXT',
      message: `Tu próxima parada es ${event.stop.name}${line}.`,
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

// ---------- línea favorita suspendida o reactivada (C67, C81) ----------

const BUSINESS_DATETIME_FORMAT = 'dd-LL-yyyy HH:mm';

export function formatBusinessDateTime(value) {
  return toBusinessZone(value).toFormat(BUSINESS_DATETIME_FORMAT);
}

// Cada suspensión o reactivación es un evento nuevo (C86): la clave lleva la
// marca del momento, porque el mismo destinatario puede recibir varios a lo
// largo del tiempo. Solo se avisa a cuentas activas (los favoritos requieren
// cuenta, NTF-01).
export async function notifyFavoriteLine(line, { kind, reason, expectedResumeAt }) {
  const favorites = await FavoriteLine.findAll({
    where: { lineId: line.id },
    include: [{ model: User, required: true, where: { status: 'ACTIVE' }, attributes: ['id'] }],
  });
  const suspended = kind === 'FAVORITE_LINE_SUSPENDED';
  let message = suspended
    ? `Tu línea favorita ${line.code} fue suspendida. Motivo: ${reason}.`
    : `Tu línea favorita ${line.code} volvió a operar.`;
  if (suspended && expectedResumeAt) {
    message += ` Reanudación estimada: ${formatBusinessDateTime(expectedResumeAt)}.`;
  }
  return notifyUsers({
    userIds: favorites.map((favorite) => favorite.userId),
    type: kind,
    message,
    payload: { lineId: line.id, lineCode: line.code },
    relatedType: 'line',
    relatedId: line.id,
    dedupKey: `${kind}:${line.id}:${Date.now()}`,
  });
}

// ---------- estado del vehículo asignado (NTF-02) ----------

const VEHICLE_STATUS_LABEL = {
  OPERATIONAL: 'operativo',
  OPERATIONAL_WITH_OBSERVATIONS: 'operativo con observaciones',
  MAINTENANCE: 'en mantenimiento',
  OUT_OF_SERVICE: 'fuera de servicio',
};

// Avisa a los conductores con un turno programado o en curso en el vehículo
// cuando el administrador cambia su estado. Quien lo cambia (el conductor, en
// su propio turno) no se avisa a sí mismo: este aviso solo sale de ADM.
export async function notifyVehicleStatusChange({ vehicle, change }) {
  const shifts = await Shift.findAll({
    where: { vehicleId: vehicle.id, status: ['SCHEDULED', 'IN_PROGRESS'] },
    attributes: ['driverId'],
  });
  const from = VEHICLE_STATUS_LABEL[change.fromStatus];
  const to = VEHICLE_STATUS_LABEL[change.toStatus];
  return notifyUsers({
    userIds: shifts.map((shift) => shift.driverId),
    type: 'VEHICLE_STATUS_CHANGED',
    message:
      `El vehículo ${vehicle.identifier} asignado a tu turno pasó de ${from} a ${to}.` +
      (change.reason ? ` Motivo: ${change.reason}` : ''),
    payload: {
      vehicleId: vehicle.id,
      vehicleIdentifier: vehicle.identifier,
      fromStatus: change.fromStatus,
      toStatus: change.toStatus,
    },
    relatedType: 'vehicle',
    relatedId: vehicle.id,
    dedupKey: `VEHICLE_STATUS_CHANGED:${change.id}`,
  });
}
