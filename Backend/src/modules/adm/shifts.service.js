import { randomUUID } from 'node:crypto';
import { Op } from 'sequelize';
import { Driver, Line, Route, Shift, Trip, User, Vehicle } from '../../db/models/index.js';
import { sequelize } from '../../db/connection.js';
import { AppError, ConflictError, NotFoundError } from '../../shared/errors.js';
import { parsePagination, toPagedList } from '../../shared/pagination.js';
import { OPERATIONAL_STATUSES } from '../../db/enums.js';
import { closeTripContext } from '../via/stopRequestLifecycle.js';
import { publishTripEnd } from '../veh/tripEnd.js';
import { notifyUsers } from '../ntf/service.js';
import { formatBusinessDateTime } from '../ntf/events.js';
import { serializeShift, serializeTripBrief } from '../veh/serializers.js';
import { leaveTripRoom } from '../../realtime/index.js';

// Turnos y viajes desde administración (ADM-01, ADM-03; C55, C75, C76). Los
// ciclos de vida son los de la sección «Ciclos de vida» del README: aquí solo
// el admin cancela viajes (C55), nunca turnos en curso (C75), y todo cambio
// avisa al conductor con el detalle (C75).

const OVERLAP_WHERE = (start, end, excludeId) => ({
  status: ['SCHEDULED', 'IN_PROGRESS'],
  scheduledStart: { [Op.lt]: end },
  scheduledEnd: { [Op.gt]: start },
  ...(excludeId ? { id: { [Op.ne]: excludeId } } : {}),
});

async function loadDriver(driverId) {
  const driver = await Driver.findByPk(driverId, { include: [{ model: User, required: true }] });
  if (!driver) throw new NotFoundError('El conductor no existe; créalo primero (C72)');
  if (driver.User.status !== 'ACTIVE') {
    throw new AppError(409, 'USER_DISABLED', 'El conductor está deshabilitado (C71)');
  }
  return driver;
}

async function loadAssignableVehicle(vehicleId) {
  const vehicle = await Vehicle.findByPk(vehicleId);
  if (!vehicle) throw new NotFoundError('El vehículo no existe');
  if (!vehicle.isEnabled) {
    throw new AppError(409, 'VEHICLE_DISABLED', 'El vehículo está deshabilitado (C70)');
  }
  if (!OPERATIONAL_STATUSES.includes(vehicle.status)) {
    throw new AppError(
      409,
      'VEHICLE_NOT_OPERATIONAL',
      `El vehículo ${vehicle.identifier} está ${vehicle.status}; resuélvelo antes de asignarlo (C59, C60)`,
    );
  }
  return vehicle;
}

// C76: sin descanso mínimo, solo se valida que los turnos no se superpongan,
// del conductor y del vehículo (un vehículo no puede estar en dos turnos).
const OVERLAP_MESSAGES = {
  driverId: (range) =>
    `El conductor ya tiene un turno que se superpone (${range}); no hay descanso mínimo pero los turnos no pueden cruzarse (C76)`,
  vehicleId: (range) => `El vehículo ya está asignado a un turno que se superpone (${range}) (C76)`,
};

const RESOURCE_MODELS = { driverId: Driver, vehicleId: Vehicle };

// Dentro de la transacción que escribe el turno, bloquear la fila del
// conductor o del vehículo serializa a quienes asignan el mismo recurso: el
// segundo espera el commit del primero y su chequeo ya ve el turno nuevo. En
// SQLite el bloqueo se ignora y la cola de transacciones serializa igual. NO KEY
// UPDATE alcanza y no frena los inserts que apuntan a la fila por clave foránea.
async function assertResourceFree(
  column,
  id,
  { scheduledStart, scheduledEnd, excludeShiftId },
  transaction,
) {
  if (transaction) {
    await RESOURCE_MODELS[column].findByPk(id, {
      transaction,
      lock: transaction.LOCK.NO_KEY_UPDATE,
    });
  }
  const overlap = await Shift.findOne({
    where: { [column]: id, ...OVERLAP_WHERE(scheduledStart, scheduledEnd, excludeShiftId) },
    transaction,
  });
  if (overlap) {
    throw new ConflictError(
      OVERLAP_MESSAGES[column](
        `${overlap.scheduledStart.toISOString()} – ${overlap.scheduledEnd.toISOString()}`,
      ),
    );
  }
}

// Orden global de bloqueos: turno → conductor → vehículo. startShift,
// finishShift y startTrip (veh) toman primero la fila del turno; aquí, quien
// edita un turno existente también. Con un orden fijo dos operaciones no se
// esperan mutuamente (deadlock en PostgreSQL).
async function assertNoOverlap({ driverId, vehicleId, ...window }, transaction) {
  await assertResourceFree('driverId', driverId, window, transaction);
  await assertResourceFree('vehicleId', vehicleId, window, transaction);
}

// C76: un viaje cae en el turno si inicia en [inicio, término).
const startsWithinShift = (tripStart, shiftStart, shiftEnd) =>
  tripStart >= shiftStart && tripStart < shiftEnd;

// Un recorrido solo se asigna si está activo, su línea no está desactivada
// (ADM-01, C67; una línea suspendida sí admite turnos) y su trazado no falló
// (C35: hasta recalcularlo no se usa en asignaciones nuevas).
function assertRouteAssignable(route) {
  if (!route.isActive) {
    throw new AppError(409, 'ROUTE_INACTIVE', 'El recorrido está desactivado (C67)');
  }
  if (route.Line.status === 'INACTIVE') {
    throw new AppError(
      409,
      'LINE_INACTIVE',
      'El recorrido pertenece a una línea desactivada (C67)',
    );
  }
  if (route.geometryStatus === 'FAILED') {
    throw new AppError(
      409,
      'ROUTE_GEOMETRY_FAILED',
      'El trazado del recorrido falló; recalcúlalo antes de asignarlo (C35)',
    );
  }
}

// C76: cada viaje empieza dentro del horario del turno y en orden creciente.
async function assertTripFitsShift(shift, routeId, scheduledStart, sequence, excludeTripId) {
  if (!startsWithinShift(scheduledStart, shift.scheduledStart, shift.scheduledEnd)) {
    throw new AppError(
      409,
      'INVALID_SCHEDULE',
      'El viaje debe iniciar dentro del horario del turno (C76)',
    );
  }
  const route = await Route.findByPk(routeId, { include: [{ model: Line, required: true }] });
  if (!route) throw new NotFoundError('El recorrido no existe');
  assertRouteAssignable(route);
  const tripWhere = { shiftId: shift.id, id: { [Op.ne]: excludeTripId ?? 0 } };
  const siblings = await Trip.findAll({ where: tripWhere });
  const taken = new Set(siblings.map((trip) => trip.sequence));
  if (taken.has(sequence)) {
    throw new ConflictError(`Ya existe un viaje con la secuencia ${sequence} en este turno (C76)`);
  }
  const earlierUnscheduled = siblings.some(
    (trip) =>
      trip.sequence < sequence &&
      trip.status === 'SCHEDULED' &&
      trip.scheduledStart > scheduledStart,
  );
  if (earlierUnscheduled) {
    throw new ConflictError('Los viajes deben estar en orden creciente de secuencia y hora (C76)');
  }
  return route;
}

// El admin necesita saber de quién es cada turno; serializeShift (compartido con
// la vista del conductor) no lo incluye.
const DRIVER_INCLUDE = {
  model: Driver,
  required: true,
  include: [{ model: User, required: true, attributes: ['id', 'name'] }],
};

function serializeAdminShift(shift) {
  return {
    ...serializeShift(shift),
    driver: { id: shift.driverId, name: shift.Driver.User.name },
  };
}

async function loadShiftWithTrips(shiftId) {
  const shift = await Shift.findByPk(shiftId, {
    include: [
      DRIVER_INCLUDE,
      { model: Vehicle, required: true },
      { model: Trip, separate: true, order: [['sequence', 'ASC']] },
    ],
  });
  if (!shift) throw new NotFoundError('El turno no existe');
  return shift;
}

// C75 y NTF-02: cada cambio avisa al conductor e indica qué información se
// modificó: `detail` es el texto y `changes` el detalle por campo
// ({ field, from, to }). La dedup_key lleva una marca única del evento para que
// dos ediciones distintas sí avisen dos veces, aunque caigan en el mismo milisegundo.
async function notifyDriverChange(shift, detail, { changes = [], driverIds } = {}) {
  await notifyUsers({
    userIds: driverIds ?? [shift.driverId],
    type: 'ASSIGNMENT_CHANGED',
    message: `Cambio en tu turno del ${formatBusinessDateTime(shift.scheduledStart)}: ${detail}`,
    payload: { shiftId: shift.id, detail, changes },
    relatedType: 'shift',
    relatedId: shift.id,
    dedupKey: `ASSIGNMENT_CHANGED:shift:${shift.id}:${randomUUID()}`,
  });
}

export async function listShifts(query) {
  const { page, pageSize, limit, offset } = parsePagination(query);
  const where = {};
  if (query.driverId) where.driverId = query.driverId;
  if (query.status) where.status = query.status;
  const { rows, count } = await Shift.findAndCountAll({
    where,
    include: [
      DRIVER_INCLUDE,
      { model: Vehicle, required: true },
      { model: Trip, separate: true, order: [['sequence', 'ASC']] },
    ],
    order: [
      ['scheduledStart', 'DESC'],
      ['id', 'DESC'],
    ],
    limit,
    offset,
    distinct: true,
  });
  return toPagedList(
    rows.map((shift) => serializeAdminShift(shift)),
    count,
    { page, pageSize },
  );
}

export async function getShift(shiftId) {
  return serializeAdminShift(await loadShiftWithTrips(shiftId));
}

export async function createShift(body, adminUser) {
  const driver = await loadDriver(body.driverId);
  const vehicle = await loadAssignableVehicle(body.vehicleId);
  const scheduledStart = new Date(body.scheduledStart);
  const scheduledEnd = new Date(body.scheduledEnd);
  if (!(scheduledEnd > scheduledStart)) {
    throw new AppError(
      400,
      'INVALID_SCHEDULE',
      'El término del turno debe ser posterior al inicio',
    );
  }
  // El solape se informa antes que los errores de los viajes; sin bloqueo, se
  // repite con bloqueo dentro de la transacción.
  const resources = {
    driverId: driver.userId,
    vehicleId: vehicle.id,
    scheduledStart,
    scheduledEnd,
  };
  await assertNoOverlap(resources);

  // C76 en memoria: hora dentro del turno, secuencias únicas y orden
  // creciente (secuencia menor ⇒ hora menor o igual).
  const planned = (body.trips ?? []).map((trip, index) => ({
    routeId: trip.routeId,
    scheduledStart: new Date(trip.scheduledStart),
    sequence: trip.sequence ?? index + 1,
  }));
  const taken = new Set();
  for (const trip of planned) {
    if (!startsWithinShift(trip.scheduledStart, scheduledStart, scheduledEnd)) {
      throw new ConflictError('Cada viaje debe iniciar dentro del horario del turno (C76)');
    }
    if (taken.has(trip.sequence)) {
      throw new ConflictError(`Secuencia de viaje repetida: ${trip.sequence} (C76)`);
    }
    taken.add(trip.sequence);
  }
  for (let index = 1; index < planned.length; index += 1) {
    const prev = planned[index - 1];
    const curr = planned[index];
    if (prev.sequence < curr.sequence && prev.scheduledStart > curr.scheduledStart) {
      throw new ConflictError(
        'Los viajes deben estar en orden creciente de secuencia y hora (C76)',
      );
    }
  }
  const routes = await Route.findAll({
    where: { id: { [Op.in]: planned.map((trip) => trip.routeId) } },
    include: [{ model: Line, required: true }],
  });
  for (const trip of planned) {
    const route = routes.find((candidate) => candidate.id === trip.routeId);
    if (!route) throw new NotFoundError(`El recorrido ${trip.routeId} no existe`);
    assertRouteAssignable(route);
  }

  let shift;
  await sequelize.transaction(async (transaction) => {
    await assertNoOverlap(resources, transaction);
    shift = await Shift.create(
      {
        driverId: driver.userId,
        vehicleId: vehicle.id,
        createdBy: adminUser.id,
        scheduledStart,
        scheduledEnd,
      },
      { transaction },
    );
    for (const trip of planned) {
      await Trip.create(
        {
          shiftId: shift.id,
          routeId: trip.routeId,
          sequence: trip.sequence,
          scheduledStart: trip.scheduledStart,
        },
        { transaction },
      );
    }
  });
  const { detail, changes } = describeShiftCreated(
    vehicle,
    scheduledStart,
    scheduledEnd,
    planned.length,
  );
  await notifyDriverChange(shift, detail, { changes });
  return serializeAdminShift(await loadShiftWithTrips(shift.id));
}

export async function updateShift(shiftId, body) {
  const notScheduled = () =>
    new AppError(
      409,
      'SHIFT_NOT_SCHEDULED',
      'Un turno en curso no se edita completo: solo sus viajes no iniciados o el vehículo (C75)',
    );
  const shift = await loadShiftWithTrips(shiftId);
  if (shift.status !== 'SCHEDULED') throw notScheduled();
  const nextDriverId = body.driverId ?? shift.driverId;
  const nextVehicleId = body.vehicleId ?? shift.vehicleId;
  const nextStart = body.scheduledStart ? new Date(body.scheduledStart) : shift.scheduledStart;
  const nextEnd = body.scheduledEnd ? new Date(body.scheduledEnd) : shift.scheduledEnd;
  if (!(nextEnd > nextStart)) {
    throw new AppError(
      400,
      'INVALID_SCHEDULE',
      'El término del turno debe ser posterior al inicio',
    );
  }
  // La carga valida existencia/habilitación/operatividad y entrega los datos
  // nuevos para describir el cambio.
  const [nextDriver, nextVehicle] = await Promise.all([
    nextDriverId === shift.driverId ? Promise.resolve(null) : loadDriver(nextDriverId),
    nextVehicleId === shift.vehicleId
      ? Promise.resolve(null)
      : loadAssignableVehicle(nextVehicleId),
  ]);
  const previousDriver = nextDriver
    ? await User.findByPk(shift.driverId, { attributes: ['name'] })
    : null;
  const { detail, changes } = describeShiftEdit(shift, {
    previousDriver,
    nextDriver,
    nextVehicle,
    nextStart,
    nextEnd,
  });
  const previousDriverId = shift.driverId;
  const previousStart = shift.scheduledStart;
  await sequelize.transaction(async (transaction) => {
    await Shift.findByPk(shift.id, { transaction, lock: transaction.LOCK.NO_KEY_UPDATE });
    await assertNoOverlap(
      {
        driverId: nextDriverId,
        vehicleId: nextVehicleId,
        scheduledStart: nextStart,
        scheduledEnd: nextEnd,
        excludeShiftId: shift.id,
      },
      transaction,
    );
    // C76: si el horario se acorta, ningún viaje puede quedar fuera del turno.
    for (const trip of shift.Trips) {
      if (!startsWithinShift(trip.scheduledStart, nextStart, nextEnd)) {
        throw new ConflictError(
          `El horario del turno deja fuera al viaje ${trip.sequence}; ajústalo primero (C76)`,
        );
      }
    }
    const next = {
      driverId: nextDriverId,
      vehicleId: nextVehicleId,
      scheduledStart: nextStart,
      scheduledEnd: nextEnd,
    };
    // Condicionado al estado leído: si el conductor lo inició entretanto, no se pisa.
    const [updated] = await Shift.update(next, {
      where: { id: shift.id, status: 'SCHEDULED' },
      transaction,
    });
    if (updated === 0) throw notScheduled();
    shift.set(next);
  });
  if (nextDriverId !== previousDriverId) {
    // El conductor anterior pudo suscribirse a los viajes del turno: ya no le corresponden.
    for (const trip of shift.Trips) leaveTripRoom({ userId: previousDriverId }, trip.id);
  }
  if (changes.length > 0) {
    await notifyDriverChange(shift, detail, { changes });
    if (nextDriver) {
      // El conductor anterior pierde el turno: también debe enterarse.
      await notifyUsers({
        userIds: [previousDriverId],
        type: 'ASSIGNMENT_CHANGED',
        message: describeDriverRemoved(previousStart, nextDriver),
        payload: { shiftId: shift.id, detail, changes },
        relatedType: 'shift',
        relatedId: shift.id,
        dedupKey: `ASSIGNMENT_CHANGED:shift:${shift.id}:${randomUUID()}:removed`,
      });
    }
  }
  return serializeAdminShift(await loadShiftWithTrips(shift.id));
}

// C75: un turno en curso no se cancela; solo se modifican sus viajes no
// iniciados. El cancelado notifica al conductor.
export async function cancelShift(shiftId) {
  const notScheduled = () =>
    new AppError(409, 'SHIFT_NOT_SCHEDULED', 'Un turno en curso no se cancela (C75)');
  const shift = await loadShiftWithTrips(shiftId);
  if (shift.status !== 'SCHEDULED') throw notScheduled();
  await sequelize.transaction(async (transaction) => {
    const [updated] = await Shift.update(
      { status: 'CANCELLED' },
      { where: { id: shift.id, status: 'SCHEDULED' }, transaction },
    );
    if (updated === 0) throw notScheduled();
    await Trip.update(
      { status: 'CANCELLED', cancelReason: 'NOT_PERFORMED', actualEnd: new Date() },
      { where: { shiftId: shift.id, status: 'SCHEDULED' }, transaction },
    );
  });
  await notifyDriverChange(shift, 'turno cancelado');
  return serializeAdminShift(await loadShiftWithTrips(shift.id));
}

// C75: agregar un viaje a un turno programado o en curso, validando orden y
// horario dentro del turno (C76).
export async function addTrip(shiftId, body) {
  const shift = await loadShiftWithTrips(shiftId);
  if (!['SCHEDULED', 'IN_PROGRESS'].includes(shift.status)) {
    throw new AppError(409, 'SHIFT_CLOSED', 'El turno está cerrado; no admite viajes nuevos (C75)');
  }
  const scheduledStart = new Date(body.scheduledStart);
  const maxSequence = shift.Trips.reduce((max, trip) => Math.max(max, trip.sequence), 0);
  const sequence = body.sequence ?? maxSequence + 1;
  await assertTripFitsShift(shift, body.routeId, scheduledStart, sequence, 0);
  const trip = await Trip.create({
    shiftId: shift.id,
    routeId: body.routeId,
    sequence,
    scheduledStart,
  });
  const { detail, changes } = describeTripAdded(sequence, scheduledStart);
  await notifyDriverChange(shift, detail, { changes });
  return serializeTripBrief(trip);
}

export async function updateTrip(tripId, body) {
  const trip = await Trip.findByPk(tripId, { include: [{ model: Shift, required: true }] });
  if (!trip) throw new NotFoundError('El viaje no existe');
  const notScheduled = () =>
    new AppError(409, 'TRIP_NOT_SCHEDULED', 'Solo se editan viajes no iniciados (C75)');
  if (trip.status !== 'SCHEDULED') throw notScheduled();
  const nextStart = body.scheduledStart ? new Date(body.scheduledStart) : trip.scheduledStart;
  const nextSequence = body.sequence ?? trip.sequence;
  const nextRoute = await assertTripFitsShift(
    trip.Shift,
    body.routeId ?? trip.routeId,
    nextStart,
    nextSequence,
    trip.id,
  );
  const previousRoute =
    nextRoute.id !== trip.routeId
      ? await Route.findByPk(trip.routeId, { include: [{ model: Line }] })
      : null;
  const { detail, changes } = describeTripEdit(trip, {
    previousRoute,
    nextRoute,
    nextStart,
    nextSequence,
  });
  const next = { routeId: nextRoute.id, scheduledStart: nextStart, sequence: nextSequence };
  const [updated] = await Trip.update(next, { where: { id: trip.id, status: 'SCHEDULED' } });
  if (updated === 0) throw notScheduled();
  trip.set(next);
  if (changes.length > 0) {
    await notifyDriverChange(trip.Shift, detail, { changes });
  }
  return serializeTripBrief(trip);
}

// C55: solo el admin cancela viajes. El en curso cierra su contexto VIA con
// TRIP_CANCELLED, avisa a la sala y deja un aviso TRIP_CANCELLED a cada
// pasajero con solicitud.
export async function cancelTrip(tripId) {
  const trip = await Trip.findByPk(tripId, {
    include: [{ model: Shift, required: true, include: [{ model: Vehicle, required: true }] }],
  });
  if (!trip) throw new NotFoundError('El viaje no existe');
  const tripClosed = () => new AppError(409, 'TRIP_CLOSED', 'El viaje ya está cerrado');
  if (!['SCHEDULED', 'IN_PROGRESS'].includes(trip.status)) throw tripClosed();
  let { status } = trip;
  let events = [];
  await sequelize.transaction(async (transaction) => {
    // Condicionado al estado leído: si cambió entretanto, no se cancela ni se
    // cierra un contexto VIA que ya no corresponde.
    const cancel = () =>
      Trip.update(
        { status: 'CANCELLED', cancelReason: 'ADMIN', actualEnd: new Date() },
        { where: { id: trip.id, status }, transaction },
      );
    let [updated] = await cancel();
    if (updated === 0 && status === 'SCHEDULED') {
      // El conductor lo inició entretanto: se cancela como viaje en curso.
      ({ status } = await Trip.findByPk(trip.id, { transaction }));
      if (status === 'IN_PROGRESS') [updated] = await cancel();
    }
    if (updated === 0) throw tripClosed();
    if (status === 'IN_PROGRESS') {
      const closed = await closeTripContext({
        tripId: trip.id,
        reason: 'TRIP_CANCELLED',
        transaction,
      });
      events = closed.events;
    }
  });
  // C55: los pasajeros con solicitud reciben el aviso de cancelación.
  await publishTripEnd({
    tripId: trip.id,
    events,
    announce: status === 'IN_PROGRESS',
    notifyKind: 'TRIP_CANCELLED',
  });
  await notifyDriverChange(trip.Shift, `viaje ${trip.sequence} cancelado por el administrador`);
  return serializeTripBrief(await Trip.findByPk(trip.id));
}

// C75 + C60: cambiar el vehículo del turno (programado o en curso). El nuevo
// vehículo debe estar habilitado y operativo; si reemplaza a uno fuera de
// servicio, los viajes pendientes vuelven a estar disponibles (C60: el admin
// «reasigna otro vehículo»).
export async function reassignVehicle(shiftId, body) {
  const closed = () =>
    new AppError(409, 'SHIFT_CLOSED', 'El turno está cerrado; no admite cambios (C75)');
  const shift = await loadShiftWithTrips(shiftId);
  if (!['SCHEDULED', 'IN_PROGRESS'].includes(shift.status)) throw closed();
  const vehicle = await loadAssignableVehicle(body.vehicleId);
  if (vehicle.id === shift.vehicleId) {
    throw new ConflictError('El turno ya usa ese vehículo');
  }
  await sequelize.transaction(async (transaction) => {
    const current = await Shift.findByPk(shift.id, {
      transaction,
      lock: transaction.LOCK.NO_KEY_UPDATE,
    });
    if (!current || !['SCHEDULED', 'IN_PROGRESS'].includes(current.status)) throw closed();
    if (vehicle.id === current.vehicleId) {
      throw new ConflictError('El turno ya usa ese vehículo');
    }
    // El conductor no cambia: solo importa que el vehículo nuevo esté libre.
    await assertResourceFree(
      'vehicleId',
      vehicle.id,
      {
        scheduledStart: current.scheduledStart,
        scheduledEnd: current.scheduledEnd,
        excludeShiftId: shift.id,
      },
      transaction,
    );
    if (current.vehicleId !== shift.vehicleId) {
      shift.Vehicle = await Vehicle.findByPk(current.vehicleId, { transaction });
    }
    const [updated] = await Shift.update(
      { vehicleId: vehicle.id },
      { where: { id: shift.id, status: ['SCHEDULED', 'IN_PROGRESS'] }, transaction },
    );
    if (updated === 0) throw closed();
    // El aviso usa la fila bloqueada: horario, conductor o estado pudieron cambiar entretanto.
    shift.set({
      status: current.status,
      driverId: current.driverId,
      scheduledStart: current.scheduledStart,
      scheduledEnd: current.scheduledEnd,
    });
  });
  const { detail, changes } = describeVehicleReassigned(shift, vehicle);
  await notifyDriverChange(shift, detail, { changes });
  return serializeAdminShift(await loadShiftWithTrips(shift.id));
}

// ---------- textos de los avisos (C75, NTF-02) ----------
// Cada `describe*` arma el `detail` en español y el arreglo `changes`
// ({ field, from, to }) que recibe notifyDriverChange.

const formatRange = (start, end) =>
  `${formatBusinessDateTime(start)} – ${formatBusinessDateTime(end)}`;

const describeRoute = (route) =>
  `línea ${route.Line.code} (${route.direction === 'OUTBOUND' ? 'ida' : 'vuelta'})`;

const SHIFT_LABELS = { driver: 'conductor', vehicle: 'vehículo', schedule: 'horario' };
const TRIP_LABELS = { route: 'recorrido', start: 'hora de inicio', order: 'orden' };

const joinChanges = (changes, labels) =>
  changes.map((change) => `${labels[change.field]}: ${change.from} → ${change.to}`).join('; ');

function describeShiftCreated(vehicle, scheduledStart, scheduledEnd, tripCount) {
  const range = formatRange(scheduledStart, scheduledEnd);
  return {
    detail: `turno asignado — vehículo ${vehicle.identifier}, ${range}, ${tripCount} viaje(s)`,
    changes: [
      { field: 'vehicle', from: null, to: vehicle.identifier },
      { field: 'schedule', from: null, to: range },
    ],
  };
}

// Se llama antes de guardar: `shift` aún tiene los valores previos.
function describeShiftEdit(shift, { previousDriver, nextDriver, nextVehicle, nextStart, nextEnd }) {
  const changes = [];
  if (nextDriver) {
    changes.push({ field: 'driver', from: previousDriver?.name, to: nextDriver.User.name });
  }
  if (nextVehicle) {
    changes.push({ field: 'vehicle', from: shift.Vehicle.identifier, to: nextVehicle.identifier });
  }
  if (+nextStart !== +shift.scheduledStart || +nextEnd !== +shift.scheduledEnd) {
    changes.push({
      field: 'schedule',
      from: formatRange(shift.scheduledStart, shift.scheduledEnd),
      to: formatRange(nextStart, nextEnd),
    });
  }
  return { detail: joinChanges(changes, SHIFT_LABELS), changes };
}

const describeDriverRemoved = (previousStart, nextDriver) =>
  `Te retiraron del turno del ${formatBusinessDateTime(previousStart)}: pasó a ${nextDriver.User.name}.`;

const describeTripAdded = (sequence, scheduledStart) => ({
  detail: `viaje ${sequence} agregado — inicia ${formatBusinessDateTime(scheduledStart)}`,
  changes: [{ field: 'trip', from: null, to: sequence }],
});

// Se llama antes de guardar: `trip` aún tiene los valores previos.
function describeTripEdit(trip, { previousRoute, nextRoute, nextStart, nextSequence }) {
  const changes = [];
  if (nextRoute.id !== trip.routeId) {
    changes.push({
      field: 'route',
      from: describeRoute(previousRoute),
      to: describeRoute(nextRoute),
    });
  }
  if (+nextStart !== +trip.scheduledStart) {
    changes.push({
      field: 'start',
      from: formatBusinessDateTime(trip.scheduledStart),
      to: formatBusinessDateTime(nextStart),
    });
  }
  if (nextSequence !== trip.sequence) {
    changes.push({ field: 'order', from: trip.sequence, to: nextSequence });
  }
  return {
    detail: `viaje ${trip.sequence} editado — ${joinChanges(changes, TRIP_LABELS)}`,
    changes,
  };
}

// Se llama antes de guardar: `shift.Vehicle` aún es el vehículo anterior.
function describeVehicleReassigned(shift, vehicle) {
  const swap = `vehículo: ${shift.Vehicle.identifier} → ${vehicle.identifier}`;
  return {
    detail:
      shift.status === 'IN_PROGRESS'
        ? `${swap}; sus viajes pendientes vuelven a estar disponibles (C60)`
        : swap,
    changes: [{ field: 'vehicle', from: shift.Vehicle.identifier, to: vehicle.identifier }],
  };
}
