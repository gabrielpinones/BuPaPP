import { Op } from 'sequelize';
import {
  Line,
  Linkage,
  OperationSettings,
  Route,
  Shift,
  Stop,
  StopRequest,
  Trip,
  TripStop,
  Vehicle,
} from '../../db/models/index.js';
import { MAX_STOP_REQUESTS_PER_LINKAGE } from '../../config/constants.js';
import { sequelize } from '../../db/connection.js';
import { AppError } from '../../shared/errors.js';
import { haversineM } from '../../shared/geo.js';
import { leaveTripRoom, publishToTripRoom } from '../../realtime/index.js';
import { notifyStopNext } from '../ntf/events.js';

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
      await request.update({ status: 'CLOSED', closeReason: reason, closedAt }, { transaction });
      events.push({
        tripId,
        requestId: request.id,
        linkageId: linkage.id,
        status: 'CLOSED',
        closeReason: reason,
        stop: { code: request.Stop.code, name: request.Stop.name },
      });
    }
  }
  return { closedAt, events };
}

// Vínculo y solicitud de parada (VIA-01 a VIA-03, C45 a C52). El CEO definió
// el 13-10-2026: vincular solo exige un viaje en curso del vehículo (C46, sin
// validar la ubicación del pasajero); una vinculación activa por pasajero;
// una solicitud abierta por vinculación. Los estados y cierres siguen la
// sección «Ciclos de vida» del README.

function ownerScope(auth) {
  return auth.kind === 'guest' ? { guestSessionId: auth.guestSessionId } : { userId: auth.userId };
}

async function ownedLinkage(auth, linkageId) {
  const linkage = await Linkage.findOne({ where: { id: linkageId, ...ownerScope(auth) } });
  if (!linkage) throw new AppError(404, 'LINKAGE_NOT_FOUND', 'La vinculación no existe');
  return linkage;
}

function requireActive(linkage) {
  if (linkage.unlinkedAt !== null) {
    throw new AppError(409, 'LINKAGE_CLOSED', 'La vinculación ya está cerrada');
  }
}

function serializeStop(tripStop) {
  return {
    tripStopId: tripStop.id,
    stopId: tripStop.stopId,
    code: tripStop.Stop.code,
    name: tripStop.Stop.name,
    stopOrder: tripStop.stopOrder,
    latitude: tripStop.Stop.latitude,
    longitude: tripStop.Stop.longitude,
  };
}

function serializeRequest(request) {
  return {
    id: request.id,
    stopId: request.stopId,
    stop: request.Stop ? { code: request.Stop.code, name: request.Stop.name } : null,
    status: request.status,
    closeReason: request.closeReason,
    requestedAt: request.requestedAt,
    closedAt: request.closedAt,
  };
}

async function pendingStops(tripId) {
  const rows = await TripStop.findAll({
    where: { tripId, passStatus: 'PENDING' },
    order: [['stopOrder', 'ASC']],
    include: [{ model: Stop, required: true }],
  });
  return rows.map(serializeStop);
}

// VIA-01: vincularse por QR o código. C46: solo se comprueba que el código
// sea de un vehículo con un viaje en curso. Devuelve los paraderos aún no
// superados (doc 2.2).
// Un código desconocido y el de un vehículo sin viaje en curso responden igual (mismo
// estado, código y mensaje): si no, el 409 distinto delataba qué códigos existen.
const linkCodeNotFound = () =>
  new AppError(404, 'LINK_CODE_NOT_FOUND', 'El código no corresponde a un vehículo en servicio');

// Vehículo y viaje al que lleva un código; lo comparten la vista previa y la vinculación.
async function findLinkableTrip(linkCode) {
  const vehicle = await Vehicle.findOne({ where: { linkCode } });
  if (!vehicle) throw linkCodeNotFound();
  // El viaje en curso más reciente de un turno en curso: un viaje que quedó abierto de un
  // turno anterior (o bajo un turno ya terminado) no debe captar a los pasajeros, porque
  // sus solicitudes nunca llegarían al conductor que está operando el vehículo.
  const trip = await Trip.findOne({
    where: { status: 'IN_PROGRESS' },
    include: [
      {
        model: Shift,
        required: true,
        where: { vehicleId: vehicle.id, status: 'IN_PROGRESS' },
      },
      { model: Route, required: true, include: [{ model: Line, required: true }] },
    ],
    order: [
      ['actualStart', 'DESC NULLS LAST'],
      ['id', 'DESC'],
    ],
  });
  if (!trip) throw linkCodeNotFound();
  return { vehicle, trip };
}

function serializeLinkTrip(trip, vehicle) {
  return {
    id: trip.id,
    line: { id: trip.Route.Line.id, code: trip.Route.Line.code, name: trip.Route.Line.name },
    direction: trip.Route.direction,
    vehicleIdentifier: vehicle.identifier,
  };
}

// Vista previa del bus antes de vincularse: el pasajero confirma vehículo, línea y
// sentido. No crea nada; sus fallos cuentan en el mismo límite que la vinculación.
export async function previewLinkage({ linkCode }) {
  const { vehicle, trip } = await findLinkableTrip(linkCode);
  return { trip: serializeLinkTrip(trip, vehicle) };
}

export async function createLinkage({ auth, linkCode, method }) {
  const { vehicle, trip } = await findLinkableTrip(linkCode);

  const active = await Linkage.findOne({ where: { unlinkedAt: null, ...ownerScope(auth) } });
  if (active) {
    throw new AppError(
      409,
      'ALREADY_LINKED',
      'Ya tienes una vinculación activa; desvincúlate primero',
    );
  }

  let linkage;
  try {
    linkage = await Linkage.create({
      tripId: trip.id,
      ...ownerScope(auth),
      method,
      linkedAt: new Date(),
    });
  } catch (err) {
    if (err.name === 'SequelizeUniqueConstraintError') {
      throw new AppError(
        409,
        'ALREADY_LINKED',
        'Ya tienes una vinculación activa; desvincúlate primero',
      );
    }
    throw err;
  }

  return {
    linkage: {
      id: linkage.id,
      tripId: trip.id,
      method: linkage.method,
      linkedAt: linkage.linkedAt,
    },
    trip: serializeLinkTrip(trip, vehicle),
    stops: await pendingStops(trip.id),
  };
}

// VIA-01: desvincularse. Cierra la vinculación (UNLINKED) y sus solicitudes
// abiertas, en la misma transacción (ciclos de vida).
export async function unlink({ auth, linkageId }) {
  const linkage = await ownedLinkage(auth, linkageId);
  requireActive(linkage);

  let closed;
  await sequelize.transaction(async (transaction) => {
    closed = await closeTripContext({
      tripId: linkage.tripId,
      reason: 'UNLINKED',
      linkageId: linkage.id,
      transaction,
    });
  });

  for (const event of closed.events) {
    publishToTripRoom(linkage.tripId, 'request:status', { tripId: linkage.tripId, ...event });
  }
  // Sin vinculación ya no tiene derecho a la sala: se saca a sus sockets.
  leaveTripRoom(linkage, linkage.tripId);
  return {
    id: linkage.id,
    unlinkedAt: closed.closedAt,
    endReason: 'UNLINKED',
    closedRequests: closed.events.length,
  };
}

// VIA-03: estado actual de la vinculación al reconectar (doc 2.2): resumen
// del viaje, paraderos aún no superados y solicitudes con su estado.
// Última posición del bus para el pasajero vinculado. A diferencia de la vista pública
// (que oculta el bus tras 10 min sin datos, C43), aquí siempre se entrega mientras la
// vinculación está activa, con `stale` para el aviso «Ubicación desactualizada».
async function lastPosition(trip) {
  if (!trip.lastLocationAt) return null;
  const settings = await OperationSettings.findOne();
  const ageSeconds = (Date.now() - trip.lastLocationAt.getTime()) / 1000;
  return {
    latitude: trip.lastLatitude,
    longitude: trip.lastLongitude,
    at: trip.lastLocationAt,
    stale: settings ? ageSeconds > settings.staleLocationSeconds : true,
  };
}

export async function getLinkageState({ auth, linkageId }) {
  const linkage = await ownedLinkage(auth, linkageId);
  const trip = await Trip.findByPk(linkage.tripId, {
    include: [
      { model: Route, required: true, include: [{ model: Line, required: true }] },
      { model: Shift, required: true, include: [{ model: Vehicle, required: true }] },
    ],
  });
  const requests = await StopRequest.findAll({
    where: { linkageId: linkage.id },
    order: [
      ['requestedAt', 'DESC'],
      ['id', 'DESC'],
    ],
    limit: MAX_STOP_REQUESTS_PER_LINKAGE, // las más recientes, aunque haya filas de antes del tope
    include: [{ model: Stop }],
  });
  return {
    id: linkage.id,
    status: linkage.unlinkedAt === null ? 'ACTIVE' : 'CLOSED',
    endReason: linkage.endReason,
    linkedAt: linkage.linkedAt,
    unlinkedAt: linkage.unlinkedAt,
    trip: trip
      ? {
          id: trip.id,
          line: { id: trip.Route.Line.id, code: trip.Route.Line.code, name: trip.Route.Line.name },
          direction: trip.Route.direction,
          vehicleIdentifier: trip.Shift.Vehicle.identifier,
          position: linkage.unlinkedAt === null ? await lastPosition(trip) : null,
        }
      : null,
    stops: linkage.unlinkedAt === null ? await pendingStops(linkage.tripId) : [],
    requests: requests.map(serializeRequest),
  };
}

// VIA-02: solicitar parada (C48 a C52). La clave de idempotencia (header
// Idempotency-Key, C50) evita duplicados por reintentos del cliente.
export async function createStopRequest({ auth, linkageId, stopId, idempotencyKey }) {
  const linkage = await ownedLinkage(auth, linkageId);
  requireActive(linkage);

  const duplicated = await StopRequest.findOne({ where: { idempotencyKey } });
  if (duplicated) {
    if (duplicated.linkageId === linkage.id && duplicated.stopId === stopId) {
      return { request: serializeRequest(duplicated), duplicated: true };
    }
    throw new AppError(
      409,
      'IDEMPOTENCY_MISMATCH',
      'La clave de idempotencia ya se usó con otro destino',
    );
  }

  const open = await StopRequest.findOne({
    where: { linkageId: linkage.id, status: { [Op.ne]: 'CLOSED' } },
  });
  if (open) {
    throw new AppError(
      409,
      'OPEN_REQUEST_EXISTS',
      'Ya tienes una solicitud abierta; para cambiar de destino, cancela y crea otra (C48)',
    );
  }

  // Tope de filas por vinculación: abiertas y cerradas, para que cancelar y volver
  // a pedir no acumule historial sin fin.
  const requested = await StopRequest.count({ where: { linkageId: linkage.id } });
  if (requested >= MAX_STOP_REQUESTS_PER_LINKAGE) {
    throw new AppError(
      429,
      'STOP_REQUEST_LIMIT',
      'Alcanzaste el máximo de solicitudes de este viaje; desvincúlate y vincúlate de nuevo',
    );
  }

  const trip = await Trip.findByPk(linkage.tripId);
  if (!trip || trip.status !== 'IN_PROGRESS') {
    throw new AppError(409, 'TRIP_NOT_IN_PROGRESS', 'El viaje ya no está en curso');
  }
  const tripStops = await TripStop.findAll({
    where: { tripId: linkage.tripId },
    order: [['stopOrder', 'ASC']],
  });
  const destination = tripStops.find((tripStop) => tripStop.stopId === stopId);
  if (!destination) {
    throw new AppError(
      404,
      'STOP_NOT_IN_ROUTE',
      'El paradero no pertenece al recorrido de este viaje',
    );
  }
  if (destination.passStatus !== 'PENDING') {
    throw new AppError(409, 'STOP_ALREADY_PASSED', 'El vehículo ya superó ese paradero');
  }

  // C52: nace PRÓXIMA si el destino ya es el siguiente paradero; si no, ENVIADA.
  const nextStop = tripStops.find((tripStop) => tripStop.passStatus === 'PENDING');
  const isNext = nextStop !== undefined && nextStop.stopId === stopId;

  // C49: si es el siguiente paradero y el vehículo está a menos de
  // min_request_distance_m, la app sugiere usar el timbre.
  if (isNext && trip.lastLocationAt !== null) {
    const stop = await Stop.findByPk(stopId);
    const distance = haversineM(
      trip.lastLatitude,
      trip.lastLongitude,
      stop.latitude,
      stop.longitude,
    );
    const settings = await OperationSettings.findOne();
    if (!settings) {
      throw new AppError(
        500,
        'SETTINGS_NOT_INITIALIZED',
        'La configuración de operación no está inicializada',
      );
    }
    if (distance < settings.minRequestDistanceM) {
      throw new AppError(
        409,
        'TOO_CLOSE_TO_STOP',
        `El vehículo está a menos de ${settings.minRequestDistanceM} m del paradero; la app sugiere usar el timbre (C49)`,
      );
    }
  }

  let request;
  try {
    request = await StopRequest.create({
      linkageId: linkage.id,
      stopId,
      status: isNext ? 'NEXT' : 'SENT',
      idempotencyKey,
      requestedAt: new Date(),
    });
  } catch (err) {
    if (err.name === 'SequelizeUniqueConstraintError') {
      throw new AppError(409, 'OPEN_REQUEST_EXISTS', 'Ya tienes una solicitud abierta');
    }
    throw err;
  }

  const created = await StopRequest.findByPk(request.id, { include: [{ model: Stop }] });
  publishToTripRoom(linkage.tripId, 'stop:requested', {
    tripId: linkage.tripId,
    requestId: created.id,
    status: created.status,
    stop: { id: stopId, code: created.Stop.code, name: created.Stop.name },
  });
  // C52 + C81: si nació PRÓXIMA, el destino ya es el siguiente y se avisa.
  if (created.status === 'NEXT') {
    await notifyStopNext([
      {
        tripId: linkage.tripId,
        requestId: created.id,
        linkageId: linkage.id,
        status: 'NEXT',
        stop: { code: created.Stop.code, name: created.Stop.name },
      },
    ]);
  }
  return { request: serializeRequest(created), duplicated: false };
}

// C48: cancelar solo mientras está ENVIADA; si ya pasó a PRÓXIMA, se
// rechaza con 409 (para cambiar de destino se cancela y se crea otra).
export async function cancelStopRequest({ auth, linkageId, requestId }) {
  const linkage = await ownedLinkage(auth, linkageId);
  const request = await StopRequest.findOne({ where: { id: requestId, linkageId: linkage.id } });
  if (!request) throw new AppError(404, 'REQUEST_NOT_FOUND', 'La solicitud no existe');
  if (request.status !== 'SENT') {
    throw new AppError(
      409,
      'REQUEST_NOT_SENT',
      'Solo puedes cancelarla mientras está ENVIADA; si ya es el siguiente paradero, el conductor la recibirá como próxima (C48)',
    );
  }
  await request.update({
    status: 'CLOSED',
    closeReason: 'CANCELLED_BY_PASSENGER',
    closedAt: new Date(),
  });
  publishToTripRoom(linkage.tripId, 'request:status', {
    tripId: linkage.tripId,
    requestId: request.id,
    status: 'CLOSED',
    closeReason: 'CANCELLED_BY_PASSENGER',
  });
  return serializeRequest(request);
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
      await request.update({ status: 'CLOSED', closeReason, closedAt: now }, { transaction });
      events.push({
        tripId,
        requestId: request.id,
        linkageId: request.linkageId,
        status: 'CLOSED',
        closeReason,
        stop: { code: request.Stop.code, name: request.Stop.name },
      });
    } else if (
      request.status === 'SENT' &&
      nextPending !== null &&
      nextPending.stopId === request.stopId
    ) {
      await request.update({ status: 'NEXT' }, { transaction });
      events.push({
        tripId,
        requestId: request.id,
        linkageId: request.linkageId,
        status: 'NEXT',
        stop: { code: request.Stop.code, name: request.Stop.name },
      });
    }
  }
  return events;
}
