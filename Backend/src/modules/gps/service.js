import { Op } from 'sequelize';
import {
  Line,
  OperationSettings,
  Route,
  RouteStop,
  Shift,
  Stop,
  Trip,
  TripDeviation,
  TripStop,
  Vehicle,
} from '../../db/models/index.js';
import { sequelize } from '../../db/connection.js';
import {
  GPS_ACCURACY_MAX_M,
  GPS_CLOCK_SKEW_SECONDS,
  HIDE_VEHICLE_AFTER_SECONDS,
  ROUTE_DEVIATION,
} from '../../config/constants.js';
import { AppError, ConflictError } from '../../shared/errors.js';
import { segmentToPointM } from '../../shared/geo.js';
import {
  publishToTripRoom,
  publishTripEnded,
  publishVehiclePosition,
} from '../../realtime/index.js';
import { detectPasses } from './detection.js';
import { advanceStopRequests } from '../via/service.js';
import { notifyStopNext } from '../ntf/events.js';

// GPS del conductor en viaje (C79, C03, C51). El lote solo se acepta con un
// viaje en curso asignado a ese conductor; se descartan las lecturas con
// precisión peor que 50 m, se guarda solo la última posición (doc 2.2) y se
// marcan los paraderos superados o sin registro, todo en una transacción.

export async function loadSettings() {
  const settings = await OperationSettings.findOne();
  if (!settings) {
    throw new AppError(
      500,
      'SETTINGS_NOT_INITIALIZED',
      'La configuración de operación no está inicializada; ejecuta npm run seed',
    );
  }
  return settings;
}

// Paraderos del viaje en orden (C03). Si el viaje todavía no tiene copia
// (se crea al iniciar el viaje, Fase 6), se copia desde el recorrido para
// que el lote de GPS nunca falle por eso.
async function loadTripStops(trip, transaction) {
  const query = {
    where: { tripId: trip.id },
    order: [['stopOrder', 'ASC']],
    include: [{ model: Stop, required: true }],
    transaction,
  };
  const existing = await TripStop.findAll(query);
  if (existing.length > 0) return existing;

  const routeStops = await RouteStop.findAll({
    where: { routeId: trip.routeId },
    order: [['stopOrder', 'ASC']],
    include: [{ model: Stop, required: true }],
    transaction,
  });
  if (routeStops.length === 0) {
    throw new ConflictError(
      'El recorrido del viaje no tiene paraderos; no se puede registrar el GPS',
    );
  }
  await TripStop.bulkCreate(
    routeStops.map((routeStop) => ({
      tripId: trip.id,
      stopId: routeStop.stopId,
      stopOrder: routeStop.stopOrder,
    })),
    { transaction },
  );
  return TripStop.findAll(query);
}

// Desvío de ruta (C78): la lectura más nueva a más de ROUTE_DEVIATION
// .DISTANCE_M de la polilínea abre un episodio o actualiza su máxima
// distancia; al volver dentro se cierra. Supuesto (README): el criterio «60 s
// continuos» del documento se aproxima con la lectura más nueva del lote,
// porque el modelo guarda una sola posición por viaje (doc 7).
async function trackDeviation({ trip, newest, transaction }) {
  const geometry = trip.routeGeometry ?? trip.Route?.geometry;
  if (!newest || !geometry || geometry.type !== 'LineString') return null;
  const coordinates = geometry.coordinates;
  if (!Array.isArray(coordinates) || coordinates.length < 2) return null;

  const point = { latitude: newest.latitude, longitude: newest.longitude };
  let minDistance = Infinity;
  for (let index = 1; index < coordinates.length; index += 1) {
    const from = { latitude: coordinates[index - 1][1], longitude: coordinates[index - 1][0] };
    const to = { latitude: coordinates[index][1], longitude: coordinates[index][0] };
    minDistance = Math.min(minDistance, segmentToPointM(from, to, point));
  }
  const distanceM = Math.round(minDistance);
  const offRoute = distanceM > ROUTE_DEVIATION.DISTANCE_M;
  const open = await TripDeviation.findOne({
    where: { tripId: trip.id, endedAt: null },
    transaction,
  });
  if (offRoute && !open) {
    await TripDeviation.create(
      { tripId: trip.id, startedAt: newest.recordedAt, maxDistanceM: distanceM },
      { transaction },
    );
    return { open: true, distanceM };
  }
  if (offRoute && open) {
    if (distanceM > open.maxDistanceM) {
      await open.update({ maxDistanceM: distanceM }, { transaction });
    }
    return { open: true, distanceM };
  }
  if (!offRoute && open) {
    await open.update({ endedAt: newest.recordedAt }, { transaction });
    return { closed: true };
  }
  return null;
}

export async function submitLocations({ user, tripId, locations }) {
  // Este lote sí usa la geometría (seguimiento de desvíos), a diferencia de las lecturas de posición.
  const trip = await Trip.scope('withGeometry').findByPk(tripId, {
    include: [
      {
        model: Route.scope('withGeometry'),
        required: true,
        include: [{ model: Line, required: true }],
      },
      { model: Shift, required: true, include: [{ model: Vehicle, required: true }] },
    ],
  });
  // 404 también cuando el viaje es de otro conductor: no se filtra su existencia.
  if (!trip || trip.Shift.driverId !== user.id) {
    throw new AppError(
      404,
      'TRIP_NOT_FOUND',
      'El viaje no existe o no está asignado a este conductor',
    );
  }
  if (trip.status !== 'IN_PROGRESS') {
    throw new AppError(
      409,
      'TRIP_NOT_IN_PROGRESS',
      'El viaje no está en curso; no se registra la ubicación',
    );
  }

  const settings = await loadSettings();
  const readings = locations
    .map((location) => ({ ...location, recordedAt: new Date(location.recordedAt) }))
    .sort((a, b) => a.recordedAt - b.recordedAt);
  // Una hora futura (reloj del teléfono mal puesto, o falseada) fijaría la última
  // señal del viaje por delante del reloj: la posición dejaría de avanzar hasta
  // alcanzarla y la pérdida de señal no se detectaría. Se descarta como las
  // lecturas imprecisas, y la respuesta lo cuenta para que la app avise de la hora.
  const latestAllowed = Date.now() + GPS_CLOCK_SKEW_SECONDS * 1000;
  const notFuture = readings.filter((reading) => reading.recordedAt.getTime() <= latestAllowed);
  const kept = notFuture.filter(
    (reading) => !reading.accuracyM || reading.accuracyM <= GPS_ACCURACY_MAX_M,
  );

  let passed = [];
  let unregistered = [];
  let advancedPosition = null;
  let requestEvents = [];
  let arrivedTerminal = false;
  let deviation = null;

  await sequelize.transaction(async (transaction) => {
    const tripStops = await loadTripStops(trip, transaction);
    const byId = new Map(tripStops.map((tripStop) => [tripStop.id, tripStop]));
    // Un paradero que el servidor marcó UNREGISTERED y el admin aún no revisó sigue
    // siendo candidato: un lote atrasado (reintento, subida en cola) que llega después de
    // uno más nuevo lo recorre de verdad, y debe poder corregirlo a PASSED. Los ya
    // revisados por el admin no se tocan.
    const isCandidate = (tripStop) =>
      tripStop.passStatus === 'PENDING' ||
      (tripStop.passStatus === 'UNREGISTERED' && tripStop.reviewedAt === null);
    const pendingStops = tripStops.filter(isCandidate).map((tripStop) => ({
      tripStopId: tripStop.id,
      latitude: tripStop.Stop.latitude,
      longitude: tripStop.Stop.longitude,
      done: false,
    }));

    const detection = detectPasses({
      readings: kept,
      pendingStops,
      radiusM: settings.stopPassRadiusM,
      maxSegmentSeconds: settings.staleLocationSeconds,
    });

    for (const hit of detection.passed) {
      // Condicional: si otro lote ya resolvió este paradero, no se pisa ni se informa dos veces.
      const [changed] = await TripStop.update(
        { passStatus: 'PASSED', passedAt: hit.passedAt },
        {
          where: {
            id: hit.tripStopId,
            [Op.or]: [{ passStatus: 'PENDING' }, { passStatus: 'UNREGISTERED', reviewedAt: null }],
          },
          transaction,
        },
      );
      if (changed === 0) continue;
      const tripStop = byId.get(hit.tripStopId);
      passed.push({
        tripStopId: hit.tripStopId,
        stopId: tripStop.stopId,
        code: tripStop.Stop.code,
        name: tripStop.Stop.name,
        passedAt: hit.passedAt,
      });
    }
    for (const missed of detection.unregistered) {
      const tripStop = byId.get(missed.tripStopId);
      // Los que ya estaban sin registro (candidatos de un lote anterior) no son novedad.
      if (tripStop.passStatus !== 'PENDING') continue;
      const [changed] = await TripStop.update(
        { passStatus: 'UNREGISTERED' },
        { where: { id: missed.tripStopId, passStatus: 'PENDING' }, transaction },
      );
      if (changed === 0) continue;
      unregistered.push({
        tripStopId: missed.tripStopId,
        stopId: tripStop.stopId,
        code: tripStop.Stop.code,
        name: tripStop.Stop.name,
      });
    }

    // Llegada al terminal (C55): si el lote supera el último paradero del
    // recorrido, se fija arrivedTerminalAt para el cierre automático a los
    // 15 min (job de la Fase 6).
    const lastStop = tripStops[tripStops.length - 1];
    if (lastStop && detection.passed.some((hit) => hit.tripStopId === lastStop.id)) {
      const arrival = detection.passed.find((hit) => hit.tripStopId === lastStop.id);
      await Trip.update(
        { arrivedTerminalAt: arrival.passedAt },
        { where: { id: trip.id, arrivedTerminalAt: null }, transaction },
      );
      arrivedTerminal = true;
    }

    // La posición solo avanza: la condición va en el UPDATE y no en la copia del viaje que se
    // leyó antes de la transacción, porque dos lotes solapados la leen igual y el más
    // viejo podía escribir al último y llevar la posición y la hora de señal hacia atrás.
    const newest = kept.length > 0 ? kept[kept.length - 1] : null;
    let moved = false;
    if (newest) {
      const [advanced] = await Trip.update(
        {
          lastLatitude: newest.latitude,
          lastLongitude: newest.longitude,
          lastLocationAt: newest.recordedAt,
        },
        {
          where: {
            id: trip.id,
            status: 'IN_PROGRESS',
            [Op.or]: [{ lastLocationAt: null }, { lastLocationAt: { [Op.lt]: newest.recordedAt } }],
          },
          transaction,
        },
      );
      moved = advanced === 1;
    }
    if (moved) {
      advancedPosition = {
        latitude: newest.latitude,
        longitude: newest.longitude,
        at: newest.recordedAt,
      };
    }

    // Transiciones de las solicitudes de parada del viaje (ciclos de vida):
    // paso a PRÓXIMA y cierres por paradero superado o saltado, en la misma
    // transacción que los paraderos.
    requestEvents = await advanceStopRequests({ tripId: trip.id, transaction });

    // Desvío de ruta (C78), con la lectura más nueva del lote, solo si la posición avanzó.
    if (moved) {
      deviation = await trackDeviation({ trip, newest, transaction });
    }
  });

  if (advancedPosition) {
    publishVehiclePosition({
      tripId: trip.id,
      lineId: trip.Route.lineId,
      direction: trip.Route.direction,
      vehicleIdentifier: trip.Shift.Vehicle.identifier,
      ...advancedPosition,
    });
  }
  for (const event of requestEvents) {
    publishToTripRoom(trip.id, 'request:status', event);
  }
  // C81: la solicitud que pasa a PRÓXIMA genera el aviso STOP_NEXT.
  await notifyStopNext(requestEvents);

  return {
    received: locations.length,
    accepted: kept.length,
    discardedAccuracy: notFuture.length - kept.length,
    discardedFuture: readings.length - notFuture.length,
    lastPosition: advancedPosition,
    arrivedTerminal,
    passed,
    unregistered,
    deviation,
  };
}

export function serializeLiveTrip(trip, settings, nowMs) {
  const ageSeconds = trip.lastLocationAt
    ? Math.round((nowMs - trip.lastLocationAt.getTime()) / 1000)
    : null;
  return {
    tripId: trip.id,
    line: trip.Route
      ? { id: trip.Route.Line.id, code: trip.Route.Line.code, name: trip.Route.Line.name }
      : null,
    direction: trip.Route?.direction ?? null,
    vehicleIdentifier: trip.Shift?.Vehicle?.identifier ?? null,
    latitude: trip.lastLatitude,
    longitude: trip.lastLongitude,
    at: trip.lastLocationAt,
    // Entre stale_location_seconds y HIDE_VEHICLE_AFTER_SECONDS el vehículo
    // se muestra «en gris» (stale) con la hora de su última señal (C43).
    stale: ageSeconds !== null && ageSeconds > settings.staleLocationSeconds,
    // Solo para el monitoreo del admin: sin señal desde lost_location_seconds.
    signalLost: ageSeconds === null || ageSeconds > settings.lostLocationSeconds,
  };
}

// Viajes en curso de una línea cuya última posición no supera maxAgeSeconds
// (los que el público aún puede ver, C43). La línea se filtra en SQL: así una
// lectura pública no carga los viajes de toda la red.
async function tripsWithPosition(maxAgeSeconds, lineId) {
  const settings = await loadSettings();
  const cutoff = new Date(Date.now() - maxAgeSeconds * 1000);
  const trips = await Trip.findAll({
    where: { status: 'IN_PROGRESS', lastLocationAt: { [Op.gte]: cutoff } },
    include: [
      {
        model: Route,
        required: true,
        where: { lineId },
        include: [{ model: Line, required: true }],
      },
      { model: Shift, required: true, include: [{ model: Vehicle, required: true }] },
    ],
    order: [['id', 'ASC']],
  });
  return { settings, trips };
}

// RED-03*: vehículos en servicio de una línea ahora. El pasajero/invitado ve
// los de menos de HIDE_VEHICLE_AFTER_SECONDS (10 min) sin datos; los de más
// de stale_location_seconds (30 s) van «en gris», con la hora de su última
// señal. Los de más de 10 min sin datos se ocultan (C43).
export async function lineLive(lineId) {
  const line = await Line.findByPk(lineId);
  if (!line) throw new AppError(404, 'LINE_NOT_FOUND', 'La línea no existe');
  const { settings, trips } = await tripsWithPosition(HIDE_VEHICLE_AFTER_SECONDS, line.id);
  const vehicles = trips.map((trip) => serializeLiveTrip(trip, settings, Date.now()));
  return {
    line: { id: line.id, code: line.code, name: line.name, color: line.color },
    vehicles,
  };
}

// ADM-04: monitoreo global de la operación en curso. El admin sigue viendo
// los vehículos ocultos al público, marcados como signalLost (C43).
export async function operationLive() {
  const settings = await loadSettings();
  const trips = await Trip.findAll({
    where: { status: 'IN_PROGRESS' },
    include: [
      { model: Route, required: true, include: [{ model: Line, required: true }] },
      { model: Shift, required: true, include: [{ model: Vehicle, required: true }] },
    ],
    order: [['id', 'ASC']],
  });
  const nowMs = Date.now();
  return {
    items: trips.map((trip) => serializeLiveTrip(trip, settings, nowMs)),
    total: trips.length,
  };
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
