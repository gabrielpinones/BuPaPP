import { Op } from 'sequelize';
import {
  Line,
  Route,
  Shift,
  Stop,
  Trip,
  TripDeviation,
  TripStop,
  Vehicle,
} from '../../db/models/index.js';
import { sequelize } from '../../db/connection.js';
import { ROUTE_DEVIATION } from '../../config/constants.js';
import { AppError, ConflictError } from '../../shared/errors.js';
import { loadSettings } from '../../shared/settings.js';
import { publishVehiclePosition } from '../../realtime/index.js';
import { detectPasses, distanceToLineM, filterReadings } from './detection.js';
import { advanceStopRequests, publishRequestEvents } from '../via/stopRequestLifecycle.js';
import { copyRouteStops } from '../veh/tripStops.js';
import { notifyStopNext } from '../ntf/events.js';

// GPS del conductor en viaje (C79, C03, C51). El lote solo se acepta con un
// viaje en curso asignado a ese conductor; se descartan las lecturas con
// precisión peor que 50 m, se guarda solo la última posición (doc 2.2) y se
// marcan los paraderos superados o sin registro, todo en una transacción.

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

  if ((await copyRouteStops(trip, transaction)) === 0) {
    throw new ConflictError(
      'El recorrido del viaje no tiene paraderos; no se puede registrar el GPS',
    );
  }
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

  const distanceM = Math.round(
    distanceToLineM(coordinates, { latitude: newest.latitude, longitude: newest.longitude }),
  );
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
  const notInProgress = () =>
    new AppError(
      409,
      'TRIP_NOT_IN_PROGRESS',
      'El viaje no está en curso; no se registra la ubicación',
    );
  if (trip.status !== 'IN_PROGRESS') throw notInProgress();

  const settings = await loadSettings();
  const { kept, discardedAccuracy, discardedFuture } = filterReadings(locations, Date.now());

  let passed = [];
  let unregistered = [];
  let advancedPosition = null;
  let requestEvents = [];
  let arrivedTerminal = false;
  let deviation = null;

  await sequelize.transaction(async (transaction) => {
    // Los lotes de un mismo viaje van en serie: si no, dos lotes simultáneos de un viaje
    // sin paraderos copiados los copian los dos y uno choca con el índice único (409).
    const current = await Trip.findByPk(trip.id, {
      transaction,
      lock: transaction.LOCK.NO_KEY_UPDATE,
    });
    if (current?.status !== 'IN_PROGRESS') throw notInProgress();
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
    const arrival = lastStop && detection.passed.find((hit) => hit.tripStopId === lastStop.id);
    if (arrival) {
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
  publishRequestEvents(requestEvents);
  // C81: la solicitud que pasa a PRÓXIMA genera el aviso STOP_NEXT.
  await notifyStopNext(requestEvents);

  return {
    received: locations.length,
    accepted: kept.length,
    discardedAccuracy,
    discardedFuture,
    lastPosition: advancedPosition,
    arrivedTerminal,
    passed,
    unregistered,
    deviation,
  };
}
