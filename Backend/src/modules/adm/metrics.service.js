import { Op } from 'sequelize';
import {
  Incident,
  Line,
  OperationSettings,
  Route,
  Shift,
  Trip,
  TripDeviation,
  TripStop,
} from '../../db/models/index.js';
import { AppError, NotFoundError } from '../../shared/errors.js';
import { logger } from '../../config/logger.js';

// Métricas del monitoreo (ADM-06; C78) y configuración operativa (C74). El
// filtro de fechas aplica sobre la hora programada de inicio de viajes y
// turnos, reported_at de incidencias y started_at de desvíos (supuesto
// documentado en README); sin from/to no se acota.

function rangeOf(query) {
  const where = {};
  if (query.from) where[Op.gte] = new Date(query.from);
  if (query.to) where[Op.lte] = new Date(query.to);
  return Object.keys(where).length > 0 ? where : null;
}

async function settingsOrFail() {
  const settings = await OperationSettings.findOne();
  if (!settings) throw new AppError(500, 'SETTINGS_NOT_INITIALIZED', 'Ejecuta npm run seed');
  return settings;
}

function serializeSettings(settings) {
  return {
    toleranceMinutes: settings.toleranceMinutes,
    staleLocationSeconds: settings.staleLocationSeconds,
    lostLocationSeconds: settings.lostLocationSeconds,
    stopPassRadiusM: settings.stopPassRadiusM,
    minRequestDistanceM: settings.minRequestDistanceM,
    updatedBy: settings.updatedBy,
    updatedAt: settings.updatedAt,
  };
}

export async function getOperationSettings() {
  return serializeSettings(await settingsOrFail());
}

// C74: solo la tolerancia es editable; cambiarla no recalcula lo ya evaluado.
export async function updateOperationSettings({ toleranceMinutes }, adminUser) {
  const settings = await settingsOrFail();
  await settings.update({ toleranceMinutes, updatedBy: adminUser.id });
  logger.info(`tolerance_minutes a ${toleranceMinutes} por admin ${adminUser.id} (C74)`);
  return serializeSettings(settings);
}

// C78: cumplimiento (completados sobre completados + cancelados), puntualidad
// (inicios dentro de la tolerancia, C62/C74), atraso promedio, activos ahora,
// incidencias por estado y gravedad, sin registro pendiente y desvíos.
export async function metrics(query) {
  const settings = await settingsOrFail();
  if (query.lineId) {
    const line = await Line.findByPk(query.lineId);
    if (!line) throw new NotFoundError('La línea no existe');
  }
  const range = rangeOf(query);
  const scheduledRange = range ? { scheduledStart: range } : {};

  const tripWhere = { ...scheduledRange };
  const routeInclude = {
    model: Route,
    required: !!query.lineId,
    where: query.lineId ? { lineId: query.lineId } : {},
    attributes: ['id', 'lineId'],
  };
  const trips = await Trip.findAll({ where: tripWhere, include: [routeInclude] });

  const finished = trips.filter((trip) => trip.status === 'FINISHED');
  const cancelled = trips.filter((trip) => trip.status === 'CANCELLED');
  const started = trips.filter((trip) => trip.actualStart);
  const closed = finished.length + cancelled.length;
  const delays = started.map((trip) => trip.startDelayMin ?? 0);
  const onTime = started.filter(
    (trip) => (trip.startDelayMin ?? 0) <= settings.toleranceMinutes,
  ).length;

  const shiftWhere = range ? { scheduledStart: range } : {};
  const shifts = await Shift.findAll({ where: shiftWhere, attributes: ['status'] });

  const incidentWhere = {};
  if (range) incidentWhere.reportedAt = range;
  const incidents = await Incident.findAll({
    where: incidentWhere,
    include: [
      {
        model: Trip,
        required: !!query.lineId,
        attributes: ['id'],
        include: [
          {
            model: Route,
            required: true,
            where: query.lineId ? { lineId: query.lineId } : {},
            attributes: ['id'],
          },
        ],
      },
    ],
  });
  const byStatus = { OPEN: 0, REVIEWED: 0, RESOLVED: 0 };
  const bySeverity = { LOW: 0, MEDIUM: 0, HIGH: 0 };
  for (const incident of incidents) {
    byStatus[incident.status] += 1;
    bySeverity[incident.severity] += 1;
  }

  const unregisteredWhere = { passStatus: 'UNREGISTERED', reviewedAt: null };
  const unregisteredPending = await TripStop.count({
    where: unregisteredWhere,
    include: [
      {
        model: Trip,
        required: true,
        attributes: ['id'],
        include: [
          {
            model: Route,
            required: !!query.lineId,
            where: query.lineId ? { lineId: query.lineId } : {},
            attributes: ['id'],
          },
        ],
      },
    ],
  });

  const deviationWhere = {};
  if (range) deviationWhere.startedAt = range;
  const deviations = await TripDeviation.count({
    where: deviationWhere,
    include: [
      {
        model: Trip,
        required: true,
        attributes: ['id'],
        include: [
          {
            model: Route,
            required: !!query.lineId,
            where: query.lineId ? { lineId: query.lineId } : {},
            attributes: ['id'],
          },
        ],
      },
    ],
  });

  const activeTripsWhere = { status: 'IN_PROGRESS' };
  const activeTrips = await Trip.count({
    where: activeTripsWhere,
    include: [
      {
        model: Route,
        required: !!query.lineId,
        where: query.lineId ? { lineId: query.lineId } : {},
        attributes: ['id'],
      },
    ],
  });

  return {
    range: { from: query.from ?? null, to: query.to ?? null, lineId: query.lineId ?? null },
    trips: {
      planned: trips.length,
      finished: finished.length,
      cancelled: cancelled.length,
      started: started.length,
      completionRate: closed > 0 ? finished.length / closed : null,
      onTimeRate: started.length > 0 ? onTime / started.length : null,
      averageStartDelayMin:
        delays.length > 0 ? delays.reduce((a, b) => a + b, 0) / delays.length : null,
      activeNow: activeTrips,
    },
    shifts: {
      scheduled: shifts.filter((shift) => shift.status === 'SCHEDULED').length,
      inProgress: shifts.filter((shift) => shift.status === 'IN_PROGRESS').length,
      finished: shifts.filter((shift) => shift.status === 'FINISHED').length,
      cancelled: shifts.filter((shift) => shift.status === 'CANCELLED').length,
      notPerformed: shifts.filter((shift) => shift.status === 'NOT_PERFORMED').length,
    },
    incidents: { total: incidents.length, byStatus, bySeverity },
    unregisteredStopsPending: unregisteredPending,
    routeDeviations: deviations,
    parameters: {
      toleranceMinutes: settings.toleranceMinutes,
    },
  };
}
