import { Op } from 'sequelize';
import {
  Driver,
  Incident,
  Line,
  Linkage,
  Route,
  Shift,
  Stop,
  StopRequest,
  Trip,
  TripStop,
  User,
  Vehicle,
  VehicleStatusChange,
} from '../../db/models/index.js';
import { AppError, NotFoundError } from '../../shared/errors.js';
import { serializeLiveTrip } from '../gps/live.service.js';
import { loadSettings } from '../../shared/settings.js';

// Monitoreo de la operación (ADM-04): al seleccionar un vehículo en el mapa el
// admin ve su conductor y turno, línea, recorrido y sentido, última ubicación
// con su hora, paraderos con solicitudes pendientes, estado del vehículo e
// incidencias. La lista de posiciones vive en GET /admin/live (Fase 4).

// Solicitudes abiertas (ENVIADA o PRÓXIMA) del viaje, agrupadas por paradero y
// en el orden del recorrido.
async function pendingStops(tripId) {
  const requests = await StopRequest.findAll({
    where: { status: ['SENT', 'NEXT'] },
    attributes: ['id', 'stopId', 'status'],
    include: [{ model: Linkage, required: true, where: { tripId }, attributes: ['id'] }],
  });
  if (requests.length === 0) return [];
  const stopIds = [...new Set(requests.map((request) => request.stopId))];
  const tripStops = await TripStop.findAll({
    where: { tripId, stopId: { [Op.in]: stopIds } },
    include: [{ model: Stop, required: true, attributes: ['id', 'code', 'name'] }],
    order: [['stopOrder', 'ASC']],
  });
  return tripStops.map((tripStop) => {
    const forStop = requests.filter((request) => request.stopId === tripStop.stopId);
    return {
      stopId: tripStop.stopId,
      stopOrder: tripStop.stopOrder,
      code: tripStop.Stop.code,
      name: tripStop.Stop.name,
      passStatus: tripStop.passStatus,
      openRequests: forStop.length,
      nextRequests: forStop.filter((request) => request.status === 'NEXT').length,
    };
  });
}

export async function tripMonitor(tripId) {
  const trip = await Trip.findByPk(tripId, {
    include: [
      { model: Route, required: true, include: [{ model: Line, required: true }] },
      {
        model: Shift,
        required: true,
        include: [
          { model: Vehicle, required: true },
          {
            model: Driver,
            required: true,
            include: [{ model: User, required: true, attributes: ['name'] }],
          },
        ],
      },
    ],
  });
  if (!trip) throw new NotFoundError('El viaje no existe');
  if (trip.status !== 'IN_PROGRESS') {
    throw new AppError(
      409,
      'TRIP_NOT_IN_PROGRESS',
      'El viaje no está en curso; el monitoreo solo muestra viajes en curso (ADM-04)',
    );
  }
  const shift = trip.Shift;
  const vehicle = shift.Vehicle;
  const settings = await loadSettings();

  const [stops, incidents, lastChange] = await Promise.all([
    pendingStops(trip.id),
    // Las del viaje (cualquier estado) y las no resueltas del vehículo.
    Incident.findAll({
      where: {
        [Op.or]: [{ tripId: trip.id }, { vehicleId: vehicle.id, status: ['OPEN', 'REVIEWED'] }],
      },
      order: [['reportedAt', 'DESC']],
    }),
    VehicleStatusChange.findOne({
      where: { vehicleId: vehicle.id },
      order: [['changedAt', 'DESC']],
    }),
  ]);

  return {
    ...serializeLiveTrip(trip, settings, Date.now()),
    routeId: trip.routeId,
    driver: { id: shift.driverId, name: shift.Driver.User.name, rut: shift.Driver.rut },
    shift: {
      id: shift.id,
      scheduledStart: shift.scheduledStart,
      scheduledEnd: shift.scheduledEnd,
      actualStart: shift.actualStart,
      startDelayMin: shift.startDelayMin,
    },
    trip: {
      sequence: trip.sequence,
      scheduledStart: trip.scheduledStart,
      actualStart: trip.actualStart,
      startDelayMin: trip.startDelayMin,
    },
    vehicle: {
      id: vehicle.id,
      identifier: vehicle.identifier,
      licensePlate: vehicle.licensePlate,
      status: vehicle.status,
      lastStatusChange: lastChange
        ? {
            toStatus: lastChange.toStatus,
            reason: lastChange.reason,
            changedAt: lastChange.changedAt,
          }
        : null,
    },
    pendingStops: stops,
    incidents: incidents.map((incident) => ({
      id: incident.id,
      type: incident.type,
      severity: incident.severity,
      status: incident.status,
      description: incident.description,
      reportedAt: incident.reportedAt,
    })),
  };
}
