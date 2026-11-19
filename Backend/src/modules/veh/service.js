import sharp from 'sharp';
import { Op } from 'sequelize';
import {
  Incident,
  OperationSettings,
  Route,
  RouteStop,
  Shift,
  Stop,
  Trip,
  TripStop,
  Vehicle,
  VehicleStatusChange,
} from '../../db/models/index.js';
import { sequelize } from '../../db/connection.js';
import {
  AUTO_CLOSE_TERMINAL_MINUTES,
  EARLY_START,
  INCIDENT_PHOTO,
  JUSTIFICATION_WINDOW_HOURS,
  SHIFT_NOT_PERFORMED_MINUTES,
} from '../../config/constants.js';
import { AppError, NotFoundError, ValidationError } from '../../shared/errors.js';
import { parsePagination, toPagedList } from '../../shared/pagination.js';
import { writePhoto } from '../../shared/uploads.js';
import { publishToTripRoom } from '../../realtime/index.js';
import { announceTripEnded } from '../gps/service.js';
import { closeTripContext } from '../via/service.js';
import { notifyAdmins } from '../ntf/service.js';
import { notifyTripEnded } from '../ntf/events.js';

// Conductor: turnos, viajes, estado del vehículo e incidencias (VEH-01,
// VEH-03, C53 a C64). Las máquinas de estado son las de la sección «Ciclos
// de vida» del README. Solo el admin cancela viajes (C55) y devuelve un
// vehículo a operativo (C59): eso llega en la Fase 7.

// ---------- serialización ----------

export function serializeTripBrief(trip) {
  return {
    id: trip.id,
    sequence: trip.sequence,
    routeId: trip.routeId,
    scheduledStart: trip.scheduledStart,
    actualStart: trip.actualStart,
    actualEnd: trip.actualEnd,
    status: trip.status,
    endReason: trip.endReason,
    cancelReason: trip.cancelReason,
    reasonNote: trip.reasonNote,
    startDelayMin: trip.startDelayMin,
  };
}

export function serializeShift(shift, { withJustification = false } = {}) {
  return {
    id: shift.id,
    status: shift.status,
    scheduledStart: shift.scheduledStart,
    scheduledEnd: shift.scheduledEnd,
    actualStart: shift.actualStart,
    actualEnd: shift.actualEnd,
    startDelayMin: shift.startDelayMin,
    endedEarly: shift.endedEarly,
    vehicle: shift.Vehicle
      ? { id: shift.Vehicle.id, identifier: shift.Vehicle.identifier, status: shift.Vehicle.status }
      : null,
    ...(withJustification ? { justification: shift.justification } : {}),
    trips: (shift.Trips ?? []).map(serializeTripBrief),
  };
}

export function serializeIncident(incident) {
  return {
    id: incident.id,
    type: incident.type,
    severity: incident.severity,
    description: incident.description,
    photoUrl: incident.photoUrl,
    status: incident.status,
    tripId: incident.tripId,
    vehicleId: incident.vehicleId,
    reportedAt: incident.reportedAt,
  };
}

// ---------- acceso y reglas comunes ----------

async function loadSettings() {
  const settings = await OperationSettings.findOne();
  if (!settings) {
    throw new AppError(500, 'SETTINGS_NOT_INITIALIZED', 'Ejecuta npm run seed');
  }
  return settings;
}

// Turno propio del conductor (404 también si es ajeno: no se filtra su existencia).
async function ownedShift(driverId, shiftId) {
  const shift = await Shift.findByPk(shiftId, {
    include: [{ model: Vehicle, required: true }],
  });
  if (!shift || shift.driverId !== driverId) {
    throw new NotFoundError('El turno no existe o no está asignado a este conductor');
  }
  return shift;
}

// Viaje propio del conductor, con su turno y vehículo.
async function ownedTrip(driverId, tripId) {
  const trip = await Trip.findByPk(tripId, {
    include: [{ model: Shift, required: true, include: [{ model: Vehicle, required: true }] }],
  });
  if (!trip || trip.Shift.driverId !== driverId) {
    throw new NotFoundError('El viaje no existe o no está asignado a este conductor');
  }
  return trip;
}

// Estados con los que un vehículo puede salir a circular (C59, C60).
const OPERATIONAL_STATUSES = ['OPERATIONAL', 'OPERATIONAL_WITH_OBSERVATIONS'];

function assertVehicleOperational(vehicle) {
  if (!OPERATIONAL_STATUSES.includes(vehicle.status)) {
    throw new AppError(
      409,
      'VEHICLE_NOT_OPERATIONAL',
      `El vehículo ${vehicle.identifier} está ${vehicle.status}; el administrador debe resolverlo antes de continuar (C59, C60)`,
    );
  }
}

// C59: el conductor registra operativo, con observaciones o fuera de servicio,
// pero solo el admin devuelve un vehículo a operativo desde mantenimiento o
// fuera de servicio. Pasar a «fuera de servicio» siempre se permite: así
// repetir ese aviso (un reintento del cliente) no falla.
function assertDriverMaySet(vehicle, nextStatus) {
  if (OPERATIONAL_STATUSES.includes(nextStatus) && !OPERATIONAL_STATUSES.includes(vehicle.status)) {
    throw new AppError(
      409,
      'VEHICLE_NOT_OPERATIONAL',
      `El vehículo ${vehicle.identifier} está ${vehicle.status}; solo el administrador lo devuelve a operativo (C59)`,
    );
  }
}

const delayMinutes = (actual, scheduled) => Math.round((actual - scheduled) / 60000);

// Copia los paraderos del recorrido al viaje que inicia (C65: los viajes en
// curso no cambian cuando se edita el recorrido).
async function copyTripStops(trip, transaction) {
  const existing = await TripStop.count({ where: { tripId: trip.id }, transaction });
  if (existing > 0) return;
  const routeStops = await RouteStop.findAll({
    where: { routeId: trip.routeId },
    order: [['stopOrder', 'ASC']],
    transaction,
  });
  if (routeStops.length === 0) {
    throw new AppError(409, 'ROUTE_WITHOUT_STOPS', 'El recorrido del viaje no tiene paraderos');
  }
  await TripStop.bulkCreate(
    routeStops.map((routeStop) => ({
      tripId: trip.id,
      stopId: routeStop.stopId,
      stopOrder: routeStop.stopOrder,
    })),
    { transaction },
  );
}

// ---------- turnos (VEH-03) ----------

export async function listShifts(driverId, query) {
  const { page, pageSize, limit, offset } = parsePagination(query);
  const where = { driverId };
  if (query.status) where.status = query.status;
  const { rows, count } = await Shift.findAndCountAll({
    where,
    include: [
      { model: Vehicle, required: true },
      { model: Trip, separate: true, order: [['sequence', 'ASC']] },
    ],
    order: [['scheduledStart', 'DESC']],
    limit,
    offset,
    distinct: true,
  });
  return toPagedList(
    rows.map((shift) => serializeShift(shift)),
    count,
    { page, pageSize },
  );
}

export async function getShift(driverId, shiftId) {
  const shift = await ownedShift(driverId, shiftId);
  const trips = await Trip.findAll({
    where: { shiftId: shift.id },
    order: [['sequence', 'ASC']],
  });
  shift.Trips = trips;
  return serializeShift(shift, { withJustification: true });
}

// Iniciar el turno: desde 30 min antes (C53), registrando el estado del
// vehículo (C58, C59). Guarda el atraso de inicio comparado con lo previsto.
export async function startShift(driverId, shiftId, { vehicleStatus, reason }) {
  const shift = await ownedShift(driverId, shiftId);
  if (shift.status !== 'SCHEDULED') {
    throw new AppError(409, 'SHIFT_NOT_SCHEDULED', 'El turno no está programado');
  }
  const vehicle = shift.Vehicle;
  // Supuesto conservador: no se inicia un turno con el vehículo fuera de
  // servicio; el conductor reporta el estado al admin, que reasigna (C60).
  if (vehicleStatus === 'OUT_OF_SERVICE') {
    throw new AppError(
      409,
      'VEHICLE_NOT_OPERATIONAL',
      'No puedes iniciar el turno con el vehículo fuera de servicio; avisa al administrador (C60)',
    );
  }
  assertDriverMaySet(vehicle, vehicleStatus);
  const now = new Date();
  const earliest = new Date(shift.scheduledStart.getTime() - EARLY_START.SHIFT_MINUTES * 60000);
  if (now < earliest) {
    throw new AppError(
      409,
      'TOO_EARLY',
      `El turno se puede iniciar desde ${EARLY_START.SHIFT_MINUTES} min antes de su hora (C53)`,
    );
  }

  const actualStart = now;
  const startDelayMin = delayMinutes(actualStart, shift.scheduledStart);
  const fromStatus = vehicle.status;
  await sequelize.transaction(async (transaction) => {
    // Las comprobaciones de arriba se hicieron fuera de la transacción: el UPDATE repite la
    // del estado, y si otra solicitud ya inició el turno no se pisa.
    const [started] = await Shift.update(
      { status: 'IN_PROGRESS', actualStart, startDelayMin },
      { where: { id: shift.id, status: 'SCHEDULED' }, transaction },
    );
    if (started === 0) {
      throw new AppError(409, 'SHIFT_NOT_SCHEDULED', 'El turno no está programado');
    }
    await vehicle.update({ status: vehicleStatus }, { transaction });
    await VehicleStatusChange.create(
      {
        vehicleId: vehicle.id,
        changedBy: driverId,
        shiftId: shift.id,
        fromStatus,
        toStatus: vehicleStatus,
        reason: reason ?? null,
        changedAt: actualStart,
      },
      { transaction },
    );
  });
  return getShift(driverId, shift.id);
}

// Finalizar el turno: los viajes sin iniciar quedan CANCELLED con
// NOT_PERFORMED (C64) y se evalúa el término anticipado contra la tolerancia
// (C62). Un turno en curso con un viaje en curso se rechaza: primero hay que
// finalizar el viaje (supuesto conservador, ver README).
export async function finishShift(driverId, shiftId) {
  const shift = await ownedShift(driverId, shiftId);
  if (shift.status !== 'IN_PROGRESS') {
    throw new AppError(409, 'SHIFT_NOT_IN_PROGRESS', 'El turno no está en curso');
  }
  const inProgress = await Trip.findOne({
    where: { shiftId: shift.id, status: 'IN_PROGRESS' },
  });
  if (inProgress) {
    throw new AppError(
      409,
      'TRIP_IN_PROGRESS',
      'Finaliza el viaje en curso antes de cerrar el turno',
    );
  }
  const settings = await loadSettings();
  const actualEnd = new Date();
  const endedEarly =
    actualEnd < new Date(shift.scheduledEnd.getTime() - settings.toleranceMinutes * 60000);

  let cancelledTrips = 0;
  await sequelize.transaction(async (transaction) => {
    // Primero se cierra el turno con un UPDATE condicional: toma la fila del turno, la misma
    // que toca startTrip, así que ambos se ordenan y el segundo ve el resultado del primero.
    // Después se comprueba que no haya un viaje en curso (uno que arrancó justo ahora): si lo
    // hay, la transacción se revierte y el turno sigue abierto.
    const [finished] = await Shift.update(
      { status: 'FINISHED', actualEnd, endedEarly },
      { where: { id: shift.id, status: 'IN_PROGRESS' }, transaction },
    );
    if (finished === 0) {
      throw new AppError(409, 'SHIFT_NOT_IN_PROGRESS', 'El turno no está en curso');
    }
    const running = await Trip.count({
      where: { shiftId: shift.id, status: 'IN_PROGRESS' },
      transaction,
    });
    if (running > 0) {
      throw new AppError(
        409,
        'TRIP_IN_PROGRESS',
        'Finaliza el viaje en curso antes de cerrar el turno',
      );
    }
    [cancelledTrips] = await Trip.update(
      { status: 'CANCELLED', cancelReason: 'NOT_PERFORMED', actualEnd },
      { where: { shiftId: shift.id, status: 'SCHEDULED' }, transaction },
    );
  });
  return { ...(await getShift(driverId, shift.id)), cancelledTrips };
}

// Cambio de estado del vehículo durante el turno (C58, C59, C60). El
// conductor solo puede marcar «con observaciones» o «fuera de servicio»;
// volver a operativo es del admin. Fuera de servicio con un viaje en curso
// lo finaliza con VEHICLE_OUT_OF_SERVICE, cierra vínculos y solicitudes
// (TRIP_FINISHED) y avisa al admin, que reasigna o cancela lo pendiente.
export async function setVehicleStatus(driverId, shiftId, { status, reason }) {
  const shift = await ownedShift(driverId, shiftId);
  if (shift.status !== 'IN_PROGRESS') {
    throw new AppError(409, 'SHIFT_NOT_IN_PROGRESS', 'El turno no está en curso');
  }
  const vehicle = shift.Vehicle;
  assertDriverMaySet(vehicle, status);
  const fromStatus = vehicle.status;
  let closedEvents = [];
  let finishedTripId = null;
  const changedAt = new Date();
  await sequelize.transaction(async (transaction) => {
    const trip = await Trip.findOne({
      where: { shiftId: shift.id, status: 'IN_PROGRESS' },
      transaction,
    });
    if (status === 'OUT_OF_SERVICE' && trip) {
      const [finished] = await Trip.update(
        {
          status: 'FINISHED',
          endReason: 'VEHICLE_OUT_OF_SERVICE',
          actualEnd: changedAt,
          reasonNote: reason,
        },
        { where: { id: trip.id, status: 'IN_PROGRESS' }, transaction },
      );
      if (finished === 0) {
        throw new AppError(409, 'TRIP_NOT_IN_PROGRESS', 'El viaje ya no está en curso');
      }
      const closed = await closeTripContext({
        tripId: trip.id,
        reason: 'TRIP_FINISHED',
        transaction,
      });
      closedEvents = closed.events;
      finishedTripId = trip.id;
    }
    await vehicle.update({ status }, { transaction });
    await VehicleStatusChange.create(
      {
        vehicleId: vehicle.id,
        changedBy: driverId,
        shiftId: shift.id,
        fromStatus,
        toStatus: status,
        reason,
        changedAt,
      },
      { transaction },
    );
  });

  if (finishedTripId) {
    for (const event of closedEvents) {
      publishToTripRoom(finishedTripId, 'request:status', { tripId: finishedTripId, ...event });
    }
    await announceTripEnded(finishedTripId);
    // C60: los pasajeros con solicitud saben que el viaje terminó antes.
    await notifyTripEnded(
      closedEvents.map((event) => ({ tripId: finishedTripId, ...event })),
      { kind: 'TRIP_ENDED_EARLY' },
    );
  }
  if (status === 'OUT_OF_SERVICE') {
    await notifyAdmins({
      type: 'VEHICLE_OUT_OF_SERVICE',
      message: `El vehículo ${vehicle.identifier} quedó fuera de servicio durante un turno. Los viajes pendientes quedan bloqueados; reasigna otro vehículo o cancélalos (C60).`,
      payload: {
        vehicleId: vehicle.id,
        vehicleIdentifier: vehicle.identifier,
        shiftId: shift.id,
        tripId: finishedTripId,
        reason,
      },
      relatedType: 'vehicle',
      relatedId: vehicle.id,
      dedupKey: `VEHICLE_OUT_OF_SERVICE:shift:${shift.id}`,
    });
  }
  return { vehicleStatus: status, finishedTripId, closedRequests: closedEvents.length };
}

// Justificación del atraso del turno (C63): opcional, una por turno, editable
// hasta 24 h después de su término (el término real si ya cerró, o el previsto).
export async function setJustification(driverId, shiftId, { justification }) {
  const shift = await ownedShift(driverId, shiftId);
  const terminus = shift.actualEnd ?? shift.scheduledEnd;
  const deadline = new Date(terminus.getTime() + JUSTIFICATION_WINDOW_HOURS * 3600 * 1000);
  if (new Date() > deadline) {
    throw new AppError(
      409,
      'JUSTIFICATION_WINDOW_CLOSED',
      `La justificación se puede editar hasta ${JUSTIFICATION_WINDOW_HOURS} h después del término del turno (C63)`,
    );
  }
  await shift.update({ justification });
  return { id: shift.id, justification: shift.justification, updated: true };
}

// ---------- viajes (VEH-01, C53, C55, C65) ----------

// Iniciar un viaje: con el turno en curso, en el orden asignado, uno a la
// vez y desde 15 min antes de su hora (C53). Copia paraderos y geometría
// del recorrido (C65). Si el vehículo no está operativo el viaje queda
// bloqueado (C60).
export async function startTrip(driverId, tripId) {
  const trip = await ownedTrip(driverId, tripId);
  const shift = trip.Shift;
  if (shift.status !== 'IN_PROGRESS') {
    throw new AppError(409, 'SHIFT_NOT_IN_PROGRESS', 'Primero inicia el turno (C53)');
  }
  if (trip.status !== 'SCHEDULED') {
    throw new AppError(409, 'TRIP_NOT_SCHEDULED', 'El viaje no está programado');
  }
  assertVehicleOperational(shift.Vehicle);
  const inProgress = await Trip.findOne({ where: { shiftId: shift.id, status: 'IN_PROGRESS' } });
  if (inProgress) {
    throw new AppError(
      409,
      'TRIP_ALREADY_IN_PROGRESS',
      'Solo un viaje del turno puede estar en curso (C53)',
    );
  }
  const earlier = await Trip.findOne({
    where: { shiftId: shift.id, status: 'SCHEDULED', sequence: { [Op.lt]: trip.sequence } },
  });
  if (earlier) {
    throw new AppError(
      409,
      'TRIP_OUT_OF_ORDER',
      `Primero debes iniciar el viaje ${earlier.sequence} del turno (C53)`,
    );
  }
  const now = new Date();
  const earliest = new Date(trip.scheduledStart.getTime() - EARLY_START.TRIP_MINUTES * 60000);
  if (now < earliest) {
    throw new AppError(
      409,
      'TOO_EARLY',
      `El viaje se puede iniciar desde ${EARLY_START.TRIP_MINUTES} min antes de su hora (C53)`,
    );
  }

  const actualStart = now;
  const startDelayMin = delayMinutes(actualStart, trip.scheduledStart);
  const route = await Route.scope('withGeometry').findByPk(trip.routeId);
  await sequelize.transaction(async (transaction) => {
    // El UPDATE del turno no cambia nada: toma la fila, la misma que cierra finishShift, y
    // confirma que el turno sigue en curso. Sin ella, iniciar un viaje y cerrar el turno
    // a la vez podían dejar un viaje en curso bajo un turno terminado.
    const [shiftOpen] = await Shift.update(
      { status: 'IN_PROGRESS' },
      { where: { id: shift.id, status: 'IN_PROGRESS' }, transaction },
    );
    if (shiftOpen === 0) {
      throw new AppError(409, 'SHIFT_NOT_IN_PROGRESS', 'Primero inicia el turno (C53)');
    }
    const [started] = await Trip.update(
      {
        status: 'IN_PROGRESS',
        actualStart,
        startDelayMin,
        routeGeometry: route?.geometry ?? null,
      },
      { where: { id: trip.id, status: 'SCHEDULED' }, transaction },
    );
    if (started === 0) {
      throw new AppError(409, 'TRIP_NOT_SCHEDULED', 'El viaje no está programado');
    }
    const others = await Trip.count({
      where: { shiftId: shift.id, status: 'IN_PROGRESS', id: { [Op.ne]: trip.id } },
      transaction,
    });
    if (others > 0) {
      throw new AppError(
        409,
        'TRIP_ALREADY_IN_PROGRESS',
        'Solo un viaje del turno puede estar en curso (C53)',
      );
    }
    await copyTripStops(trip, transaction);
  });
  const fresh = await Trip.findByPk(trip.id);
  const stops = await TripStop.findAll({
    where: { tripId: trip.id },
    order: [['stopOrder', 'ASC']],
    include: [{ model: Stop, required: true }],
  });
  return {
    trip: serializeTripBrief(fresh),
    stops: stops.map((tripStop) => ({
      tripStopId: tripStop.id,
      stopId: tripStop.stopId,
      code: tripStop.Stop.code,
      name: tripStop.Stop.name,
      stopOrder: tripStop.stopOrder,
      latitude: tripStop.Stop.latitude,
      longitude: tripStop.Stop.longitude,
      passStatus: tripStop.passStatus,
    })),
  };
}

// Finalizar un viaje (C55). Si el último paradero está superado es
// TERMINAL_REACHED; si no, se exige motivo y queda EARLY_FINISH. Cierra
// vínculos y solicitudes abiertas con TRIP_FINISHED (ciclos de vida); si fue
// un término anticipado, los pasajeros con solicitud reciben TRIP_ENDED_EARLY.
export async function finishTrip(driverId, tripId, { reasonNote }) {
  const trip = await ownedTrip(driverId, tripId);
  if (trip.status !== 'IN_PROGRESS') {
    throw new AppError(409, 'TRIP_NOT_IN_PROGRESS', 'El viaje no está en curso');
  }
  const lastStop = await TripStop.findOne({
    where: { tripId: trip.id },
    order: [['stopOrder', 'DESC']],
  });
  const reachedTerminal = lastStop?.passStatus === 'PASSED';
  if (!reachedTerminal && !reasonNote) {
    throw new AppError(
      409,
      'TRIP_TERMINAL_NOT_REACHED',
      'El viaje no ha llegado al terminal; indica un motivo para finalizarlo antes (C55)',
    );
  }
  const endReason = reachedTerminal ? 'TERMINAL_REACHED' : 'EARLY_FINISH';
  const actualEnd = new Date();

  let closedEvents = [];
  await sequelize.transaction(async (transaction) => {
    const [finished] = await Trip.update(
      {
        status: 'FINISHED',
        endReason,
        actualEnd,
        reasonNote: reasonNote ?? null,
        ...(reachedTerminal && trip.arrivedTerminalAt === null
          ? { arrivedTerminalAt: lastStop.passedAt ?? actualEnd }
          : {}),
      },
      { where: { id: trip.id, status: 'IN_PROGRESS' }, transaction },
    );
    if (finished === 0) {
      throw new AppError(409, 'TRIP_NOT_IN_PROGRESS', 'El viaje no está en curso');
    }
    const closed = await closeTripContext({
      tripId: trip.id,
      reason: 'TRIP_FINISHED',
      transaction,
    });
    closedEvents = closed.events;
  });
  for (const event of closedEvents) {
    publishToTripRoom(trip.id, 'request:status', { tripId: trip.id, ...event });
  }
  await announceTripEnded(trip.id);
  // C55: solo el término anticipado avisa; llegar al terminal no.
  if (endReason === 'EARLY_FINISH') {
    await notifyTripEnded(
      closedEvents.map((event) => ({ tripId: trip.id, ...event })),
      { kind: 'TRIP_ENDED_EARLY' },
    );
  }
  return serializeTripBrief(await Trip.findByPk(trip.id));
}

// ---------- incidencias (VEH-03, C61) ----------

// El conductor reporta una incidencia; el aviso va solo al admin (C61), que
// decide escalarla (Fase 7). Requiere un turno en curso: el vehículo es el
// del turno y el viaje, si hay uno en curso, queda asociado.
export async function createIncident(driverId, { type, severity, description, photoBuffer }) {
  const shift = await Shift.findOne({
    where: { driverId, status: 'IN_PROGRESS' },
    include: [{ model: Vehicle, required: true }],
  });
  if (!shift) {
    throw new AppError(409, 'NO_ACTIVE_SHIFT', 'Reporta la incidencia con un turno en curso');
  }
  const trip = await Trip.findOne({ where: { shiftId: shift.id, status: 'IN_PROGRESS' } });

  // La foto se valida antes de crear la fila: si la imagen es inválida no
  // queda una incidencia huérfana (C61: JPG o PNG, máximo 5 MB).
  let image = null;
  if (photoBuffer) {
    if (photoBuffer.length > INCIDENT_PHOTO.MAX_BYTES) {
      throw new ValidationError('La foto de la incidencia supera el máximo de 5 MB (C61)');
    }
    try {
      image = sharp(photoBuffer).rotate();
      const metadata = await image.metadata();
      if (!['jpeg', 'png'].includes(metadata.format)) {
        throw new ValidationError('La foto debe ser JPG o PNG (C61)');
      }
    } catch (err) {
      if (err instanceof ValidationError) throw err;
      throw new ValidationError('El archivo no es una imagen válida');
    }
  }

  const incident = await Incident.create({
    driverId,
    vehicleId: shift.Vehicle.id,
    tripId: trip?.id ?? null,
    type,
    severity,
    description,
    status: 'OPEN',
    reportedAt: new Date(),
  });

  if (image) {
    incident.photoUrl = await writePhoto(
      'incidents',
      driverId,
      image
        .resize(INCIDENT_PHOTO.MAX_SIDE_PX, INCIDENT_PHOTO.MAX_SIDE_PX, { fit: 'inside' })
        .jpeg({ quality: 85 }),
    );
    await incident.save();
  }

  await notifyAdmins({
    type: 'NEW_INCIDENT',
    message: `Nueva incidencia ${type} de gravedad ${severity} del vehículo ${shift.Vehicle.identifier}.`,
    payload: {
      incidentId: incident.id,
      type,
      severity,
      vehicleId: shift.Vehicle.id,
      tripId: incident.tripId,
    },
    relatedType: 'incident',
    relatedId: incident.id,
    dedupKey: `NEW_INCIDENT:${incident.id}`,
  });
  return serializeIncident(incident);
}

// ---------- tareas programadas (C55, C64) ----------

// Cierre automático en el terminal: viajes IN_PROGRESS cuyo último paradero
// fue superado hace más de 15 min (C55). Devuelve cuántos viajes cerró.
export async function autoCloseTrips(now = new Date()) {
  const trips = await Trip.findAll({
    where: { status: 'IN_PROGRESS', arrivedTerminalAt: { [Op.ne]: null } },
  });
  let closed = 0;
  for (const trip of trips) {
    const deadline = new Date(
      trip.arrivedTerminalAt.getTime() + AUTO_CLOSE_TERMINAL_MINUTES * 60000,
    );
    if (now <= deadline) continue;
    let closedEvents = [];
    let finished = 0;
    await sequelize.transaction(async (transaction) => {
      [finished] = await Trip.update(
        { status: 'FINISHED', endReason: 'AUTO_CLOSED', actualEnd: now },
        { where: { id: trip.id, status: 'IN_PROGRESS' }, transaction },
      );
      // Lo cerró el conductor mientras tanto: no hay nada que cerrar ni que publicar.
      if (finished === 0) return;
      const closedContext = await closeTripContext({
        tripId: trip.id,
        reason: 'TRIP_FINISHED',
        transaction,
      });
      closedEvents = closedContext.events;
    });
    if (finished === 0) continue;
    for (const event of closedEvents) {
      publishToTripRoom(trip.id, 'request:status', { tripId: trip.id, ...event });
    }
    await announceTripEnded(trip.id);
    closed += 1;
  }
  return closed;
}

// Turnos que nunca se iniciaron: NOT_PERFORMED 1 h después de su término
// previsto (C64); sus viajes programados quedan CANCELLED con NOT_PERFORMED.
export async function markShiftsNotPerformed(now = new Date()) {
  const deadline = new Date(now.getTime() - SHIFT_NOT_PERFORMED_MINUTES * 60000);
  const shifts = await Shift.findAll({
    where: { status: 'SCHEDULED', scheduledEnd: { [Op.lte]: deadline } },
  });
  let marked = 0;
  for (const shift of shifts) {
    await sequelize.transaction(async (transaction) => {
      // Condicional: si el conductor inició el turno mientras tanto, no se marca.
      const [updated] = await Shift.update(
        { status: 'NOT_PERFORMED' },
        { where: { id: shift.id, status: 'SCHEDULED' }, transaction },
      );
      if (updated === 0) return;
      await Trip.update(
        { status: 'CANCELLED', cancelReason: 'NOT_PERFORMED', actualEnd: now },
        { where: { shiftId: shift.id, status: 'SCHEDULED' }, transaction },
      );
      marked += 1;
    });
  }
  return marked;
}
