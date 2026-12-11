import { Op } from 'sequelize';
import { Line, Route, RouteSchedule, RouteStop, Shift, Stop, Trip } from '../../db/models/index.js';
import { sequelize } from '../../db/connection.js';
import { logger } from '../../config/logger.js';
import { AppError, ConflictError, NotFoundError } from '../../shared/errors.js';
import { normalizeSearchText } from '../red/search.service.js';
import { recalculateRoute } from '../red/routes.service.js';
import { notifyUsers } from '../ntf/service.js';
import { forgetLineIds } from '../../realtime/index.js';
import { sectorForLatitude } from '../../shared/stopSector.js';
import { pickCatalogFields, serializeAdminStop } from './stops.service.js';

// Gestión del catálogo de red (ADM-01; C35, C36, C40, C65–C69). La suspensión
// y reactivación de líneas (C37) vive en el módulo RED; aquí están el alta,
// edición y desactivación definitiva (C66/C67), y la edición de recorridos
// (C65) y paraderos (C40). Los viajes en curso nunca cambian: copiaron sus
// trip_stops y su geometría al iniciar (C65).

const lineSummary = (line) => ({
  id: line.id,
  code: line.code,
  name: line.name,
  color: line.color,
  status: line.status,
  statusReason: line.statusReason,
  expectedResumeAt: line.expectedResumeAt,
});

const routeSummary = (route) => ({
  id: route.id,
  lineId: route.lineId,
  direction: route.direction,
  isActive: route.isActive,
  geometryStatus: route.geometryStatus,
  geometry: route.geometry,
  distanceM: route.distanceM,
  estimatedDurationS: route.estimatedDurationS,
  stops: (route.RouteStops ?? [])
    .slice()
    .sort((a, b) => a.stopOrder - b.stopOrder)
    .map((routeStop) => ({
      stopOrder: routeStop.stopOrder,
      stopId: routeStop.stopId,
    })),
  schedules: (route.RouteSchedules ?? [])
    .slice()
    .sort((a, b) => a.dayOfWeek - b.dayOfWeek)
    .map((schedule) => ({
      dayOfWeek: schedule.dayOfWeek,
      startTime: String(schedule.startTime).slice(0, 5),
      endTime: String(schedule.endTime).slice(0, 5),
    })),
});

async function loadLine(lineId) {
  const line = await Line.findByPk(lineId);
  if (!line) throw new NotFoundError('La línea no existe');
  return line;
}

async function loadRouteWithDetails(routeId) {
  const route = await Route.scope('withGeometry').findByPk(routeId, {
    include: [{ model: RouteStop }, { model: RouteSchedule }],
  });
  if (!route) throw new NotFoundError('El recorrido no existe');
  return route;
}

// ---------- líneas ----------

export async function createLine({ code, name, color }) {
  const taken = await Line.findOne({ where: { code } });
  if (taken) throw new ConflictError('Ya existe una línea con ese código');
  const line = await Line.create({
    code,
    name,
    color,
    searchText: normalizeSearchText(code, name),
  });
  forgetLineIds(); // los clientes ya pueden suscribirse a la línea nueva
  return lineSummary(line);
}

export async function updateLine(lineId, { name, color }) {
  const line = await loadLine(lineId);
  const nextName = name ?? line.name;
  await line.update({
    name: nextName,
    color: color ?? line.color,
    ...(nextName !== line.name && { searchText: normalizeSearchText(line.code, nextName) }),
  });
  return lineSummary(line);
}

// Viajes programados futuros de una línea o un recorrido (los en curso siguen,
// C66). `routeWhere` filtra los recorridos: { lineId } o { id }.
async function futureTripsOf(routeWhere) {
  return Trip.findAll({
    where: { status: 'SCHEDULED' },
    include: [
      {
        model: Shift,
        required: true,
        where: { status: ['SCHEDULED', 'IN_PROGRESS'] },
        attributes: ['driverId'],
      },
      { model: Route, required: true, where: routeWhere, attributes: ['id'] },
    ],
    order: [['scheduledStart', 'ASC']],
  });
}

// C66: la desactivación con viajes futuros afectados responde 409 con la lista
// y se confirma con force=true.
function futureTripsConflict(code, message, trips) {
  return new AppError(409, code, message, {
    affected: trips.map((trip) => ({
      tripId: trip.id,
      routeId: trip.routeId,
      shiftId: trip.shiftId,
      driverId: trip.Shift.driverId,
      scheduledStart: trip.scheduledStart,
    })),
  });
}

// Cancela los viajes futuros (FORCED_DEACTIVATION) dentro de la transacción del
// llamador y devuelve los que de verdad cambiaron: uno que inició entre la
// lectura y esta transacción ya no está SCHEDULED y se deja intacto.
async function cancelFutureTrips(trips, { transaction }) {
  const cancelled = [];
  for (const trip of trips) {
    const [changed] = await Trip.update(
      { status: 'CANCELLED', cancelReason: 'FORCED_DEACTIVATION', actualEnd: new Date() },
      { where: { id: trip.id, status: 'SCHEDULED' }, transaction },
    );
    if (changed > 0) cancelled.push(trip);
  }
  return cancelled;
}

// C66: se avisa a los conductores de los viajes cancelados.
async function notifyDriversOfCancelledTrips(trips, { message, payload, lineId, dedupKey }) {
  for (const driverId of new Set(trips.map((trip) => trip.Shift.driverId))) {
    await notifyUsers({
      userIds: [driverId],
      type: 'ASSIGNMENT_CHANGED',
      message,
      payload,
      relatedType: 'line',
      relatedId: lineId,
      dedupKey: `${dedupKey}:driver:${driverId}`,
    });
  }
}

// C66/C67: desactivar la línea exige que no queden viajes programados
// afectados, salvo force=true, que los cancela (FORCED_DEACTIVATION) y avisa
// a los conductores. Supuesto: los turnos vacíos no se cancelan aquí; el
// admin los cancela manualmente (C75).
export async function deactivateLine(lineId, { force }, adminUser) {
  const line = await loadLine(lineId);
  if (line.status === 'INACTIVE') throw new ConflictError('La línea ya está desactivada');
  const affected = await futureTripsOf({ lineId: line.id });
  if (affected.length > 0 && !force) {
    throw futureTripsConflict(
      'LINE_HAS_FUTURE_TRIPS',
      'La línea tiene viajes programados; confirma con force=true para cancelarlos (C66)',
      affected,
    );
  }
  let cancelled;
  await sequelize.transaction(async (transaction) => {
    cancelled = await cancelFutureTrips(affected, { transaction });
    await line.update(
      { status: 'INACTIVE', statusReason: null, expectedResumeAt: null },
      { transaction },
    );
  });
  await notifyDriversOfCancelledTrips(cancelled, {
    message: `La línea ${line.code} fue desactivada y tus viajes programados fueron cancelados (C66)`,
    payload: { lineId: line.id, lineCode: line.code },
    lineId: line.id,
    dedupKey: `LINE_DEACTIVATED:${line.id}`,
  });
  logger.info(
    `Línea ${line.id} desactivada por admin ${adminUser.id} (C66), viajes cancelados: ${cancelled.length}`,
  );
  return lineSummary(await Line.findByPk(line.id));
}

export async function deleteLine(lineId) {
  const line = await loadLine(lineId);
  const routes = await Route.count({ where: { lineId: line.id } });
  if (routes > 0) {
    throw new AppError(409, 'IN_USE', 'La línea tiene recorridos; solo se desactiva (C69)', {
      routes,
    });
  }
  await line.destroy();
  forgetLineIds(); // la línea borrada ya no se puede seguir
  return { deleted: true };
}

// ---------- paraderos ----------

// Sin sector, se deduce de la latitud; el resto de la ficha es opcional (la app
// móvil crea paraderos sin ella).
export async function createStop({ code, name, latitude, longitude, ...catalog }) {
  const taken = await Stop.findOne({ where: { code } });
  if (taken) throw new ConflictError('Ya existe un paradero con ese código');
  const stop = await Stop.create({
    code,
    name,
    latitude,
    longitude,
    searchText: normalizeSearchText(code, name),
    sector: sectorForLatitude(latitude),
    ...pickCatalogFields(catalog),
  });
  return serializeAdminStop(stop);
}

export async function updateStop(stopId, { name, latitude, longitude, isActive, ...catalog }) {
  const stop = await Stop.findByPk(stopId);
  if (!stop) throw new NotFoundError('El paradero no existe');
  // C66: un paradero solo se desactiva si no está en recorridos activos.
  if (isActive === false && stop.isActive) {
    const activeRouteStops = await RouteStop.findAll({
      where: { stopId: stop.id },
      include: [{ model: Route, required: true, where: { isActive: true }, attributes: ['id'] }],
    });
    if (activeRouteStops.length > 0) {
      throw new AppError(
        409,
        'STOP_IN_ACTIVE_ROUTES',
        'El paradero está en recorridos activos; sácalo de ellos antes de desactivarlo (C66)',
        {
          affected: activeRouteStops.map((routeStop) => ({
            routeStopId: routeStop.id,
            routeId: routeStop.routeId,
          })),
        },
      );
    }
  }
  const nextName = name ?? stop.name;
  await stop.update({
    name: nextName,
    ...(nextName !== stop.name && { searchText: normalizeSearchText(stop.code, nextName) }),
    latitude: latitude ?? stop.latitude,
    longitude: longitude ?? stop.longitude,
    isActive: isActive ?? stop.isActive,
    ...(latitude !== undefined &&
      catalog.sector === undefined && {
        sector: sectorForLatitude(latitude),
      }),
    ...pickCatalogFields(catalog),
  });
  return serializeAdminStop(stop);
}

// C69: solo se elimina lo que nunca se usó.
export async function deleteStop(stopId) {
  const stop = await Stop.findByPk(stopId);
  if (!stop) throw new NotFoundError('El paradero no existe');
  const uses = await RouteStop.count({ where: { stopId: stop.id } });
  if (uses > 0) {
    throw new AppError(
      409,
      'IN_USE',
      'El paradero está usado en recorridos; solo se desactiva (C69)',
      {
        routeStops: uses,
      },
    );
  }
  await stop.destroy();
  return { deleted: true };
}

// ---------- recorridos ----------

async function loadStopsByIds(stopIds) {
  const stops = await Stop.findAll({ where: { id: { [Op.in]: stopIds } } });
  const found = new Map(stops.map((stop) => [stop.id, stop]));
  for (const stopId of stopIds) {
    if (!found.has(stopId)) throw new NotFoundError(`El paradero ${stopId} no existe`);
  }
  return stops;
}

function assertSchedules(schedules) {
  for (const schedule of schedules) {
    if (schedule.endTime <= schedule.startTime) {
      throw new AppError(
        400,
        'INVALID_SCHEDULE',
        `El horario del día ${schedule.dayOfWeek} termina antes de empezar (C36)`,
      );
    }
  }
}

// C68: UNIQUE (line_id, direction), 2–50 paraderos sin repetir (ya valida el
// esquema). C36: horarios por día. C35: intenta el trazado con ORS; sin
// proveedor queda PENDING y con falla del proveedor queda FAILED (no se usa
// en nuevas asignaciones hasta recalcularlo).
export async function createRoute({ lineId, direction, stops, schedules }, adminUser) {
  const line = await loadLine(lineId);
  if (line.status === 'INACTIVE') {
    throw new ConflictError(
      'La línea está desactivada; reactívala antes de crear recorridos (C67)',
    );
  }
  const taken = await Route.findOne({ where: { lineId, direction } });
  if (taken) {
    throw new ConflictError(
      `La línea ya tiene un recorrido ${direction === 'OUTBOUND' ? 'de ida' : 'de vuelta'} (C68)`,
    );
  }
  const stopIds = stops.map((entry) => entry.stopId);
  await loadStopsByIds(stopIds);
  assertSchedules(schedules);

  let route;
  await sequelize.transaction(async (transaction) => {
    route = await Route.create({ lineId, direction }, { transaction });
    for (const [index, stopId] of stopIds.entries()) {
      await RouteStop.create({ routeId: route.id, stopId, stopOrder: index + 1 }, { transaction });
    }
    for (const schedule of schedules) {
      await RouteSchedule.create(
        {
          routeId: route.id,
          dayOfWeek: schedule.dayOfWeek,
          startTime: schedule.startTime,
          endTime: schedule.endTime,
        },
        { transaction },
      );
    }
  });

  try {
    await recalculateRoute(route.id);
  } catch (err) {
    if (err instanceof AppError && err.code === 'ORS_NOT_CONFIGURED') {
      // Sin proveedor el recorrido queda PENDING (se calcula al recalcular).
    } else if (err instanceof AppError && err.code === 'ROUTING_FAILED') {
      // Queda FAILED: no se usa en asignaciones nuevas hasta recalcularlo (C35).
    } else {
      throw err;
    }
  }
  logger.info(`Recorrido ${route.id} creado por admin ${adminUser.id} (${direction})`);
  return routeSummary(await loadRouteWithDetails(route.id));
}

// C65: editar paraderos/horarios de un recorrido. Si cambian los paraderos,
// la geometría vuelve a calcularse; los viajes en curso no cambian (copiaron
// trip_stops y geometría al iniciarse) y los programados usan la versión
// vigente al iniciar.
export async function updateRoute(routeId, { stops, schedules }, adminUser) {
  const route = await loadRouteWithDetails(routeId);
  const stopIds = stops?.map((entry) => entry.stopId);
  if (stopIds) await loadStopsByIds(stopIds);
  let stopsChanged = false;
  await sequelize.transaction(async (transaction) => {
    if (stopIds) {
      const current = route.RouteStops.slice()
        .sort((a, b) => a.stopOrder - b.stopOrder)
        .map((routeStop) => routeStop.stopId);
      stopsChanged = JSON.stringify(current) !== JSON.stringify(stopIds);
      await RouteStop.destroy({ where: { routeId: route.id }, transaction });
      for (const [index, stopId] of stopIds.entries()) {
        await RouteStop.create(
          { routeId: route.id, stopId, stopOrder: index + 1 },
          { transaction },
        );
      }
      if (stopsChanged) {
        // C65: la geometría guardada ya no representa el recorrido: se descarta
        // y vuelve a PENDING, en la misma transacción que los paraderos.
        await Route.update(
          { geometry: null, distanceM: null, estimatedDurationS: null, geometryStatus: 'PENDING' },
          { where: { id: route.id }, transaction },
        );
      }
    }
    if (schedules) {
      assertSchedules(schedules);
      await RouteSchedule.destroy({ where: { routeId: route.id }, transaction });
      for (const schedule of schedules) {
        await RouteSchedule.create(
          {
            routeId: route.id,
            dayOfWeek: schedule.dayOfWeek,
            startTime: schedule.startTime,
            endTime: schedule.endTime,
          },
          { transaction },
        );
      }
    }
  });
  if (stopsChanged) {
    // Con proveedor se recalcula de inmediato y queda READY.
    try {
      await recalculateRoute(route.id);
    } catch (err) {
      if (!(err instanceof AppError)) throw err;
      // PENDING (sin proveedor) o FAILED: el estado queda en el recorrido.
    }
  }
  logger.info(
    `Recorrido ${route.id} editado por admin ${adminUser.id} (C65), paraderos cambiados: ${stopsChanged}`,
  );
  return routeSummary(await loadRouteWithDetails(route.id));
}

// ADM-01 / C69: un recorrido se desactiva (queda oculto y sin asignaciones
// nuevas); con viajes futuros afectados rige C66.
export async function deactivateRoute(routeId, { force }, adminUser) {
  const route = await loadRouteWithDetails(routeId);
  if (!route.isActive) throw new ConflictError('El recorrido ya está desactivado');
  const affected = await futureTripsOf({ id: route.id });
  if (affected.length > 0 && !force) {
    throw futureTripsConflict(
      'ROUTE_HAS_FUTURE_TRIPS',
      'El recorrido tiene viajes programados; confirma con force=true para cancelarlos (C66)',
      affected,
    );
  }
  let cancelled;
  await sequelize.transaction(async (transaction) => {
    cancelled = await cancelFutureTrips(affected, { transaction });
    await route.update({ isActive: false }, { transaction });
  });
  await notifyDriversOfCancelledTrips(cancelled, {
    message: 'Un recorrido fue desactivado y tus viajes programados en él fueron cancelados (C66)',
    payload: { lineId: route.lineId, routeId: route.id },
    lineId: route.lineId,
    dedupKey: `ROUTE_DEACTIVATED:${route.id}`,
  });
  logger.info(
    `Recorrido ${route.id} desactivado por admin ${adminUser.id} (C66), viajes cancelados: ${cancelled.length}`,
  );
  return routeSummary(await loadRouteWithDetails(route.id));
}

export async function reactivateRoute(routeId, adminUser) {
  const route = await loadRouteWithDetails(routeId);
  if (route.isActive) throw new ConflictError('El recorrido ya está activo');
  await route.update({ isActive: true });
  logger.info(`Recorrido ${route.id} reactivado por admin ${adminUser.id}`);
  return routeSummary(await loadRouteWithDetails(route.id));
}

export async function deleteRoute(routeId) {
  const route = await Route.findByPk(routeId);
  if (!route) throw new NotFoundError('El recorrido no existe');
  const trips = await Trip.count({ where: { routeId: route.id } });
  if (trips > 0) {
    throw new AppError(409, 'IN_USE', 'El recorrido tiene viajes; solo se desactiva (C69)', {
      trips,
    });
  }
  await sequelize.transaction(async (transaction) => {
    await RouteStop.destroy({ where: { routeId: route.id }, transaction });
    await RouteSchedule.destroy({ where: { routeId: route.id }, transaction });
    await route.destroy({ transaction });
  });
  logger.info(`Recorrido ${route.id} eliminado por admin (C69: nunca usado)`);
  return { deleted: true };
}
