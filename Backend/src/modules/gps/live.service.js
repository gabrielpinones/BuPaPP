import { Op } from 'sequelize';
import { Line, Route, Shift, Trip, Vehicle } from '../../db/models/index.js';
import { HIDE_VEHICLE_AFTER_SECONDS } from '../../config/constants.js';
import { AppError } from '../../shared/errors.js';
import { loadSettings } from '../../shared/settings.js';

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
