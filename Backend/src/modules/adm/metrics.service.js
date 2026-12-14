import { Op, col, fn, literal } from 'sequelize';
import { DateTime } from 'luxon';
import {
  Incident,
  Line,
  Route,
  Shift,
  Stop,
  StopRequest,
  Trip,
  TripDeviation,
  TripStop,
  User,
} from '../../db/models/index.js';
import { STOP_SECTOR } from '../../db/enums.js';
import { BUSINESS_TIMEZONE } from '../../config/constants.js';
import { sequelize } from '../../db/connection.js';
import { NotFoundError, ValidationError } from '../../shared/errors.js';
import { loadSettings } from '../../shared/settings.js';
import { logger } from '../../config/logger.js';

// Métricas del monitoreo (ADM-06; C78) y configuración operativa (C74). El
// filtro de fechas aplica sobre la hora programada de inicio de viajes y
// turnos, reported_at de incidencias y started_at de desvíos (supuesto
// documentado en README); sin from/to no se acota.

const MS_PER_MINUTE = 60000;
const SECONDS_PER_MINUTE = 60;

// Promedio con un decimal; null si no hay datos.
function average(values) {
  if (values.length === 0) return null;
  const mean = values.reduce((sum, value) => sum + value, 0) / values.length;
  return Math.round(mean * 10) / 10;
}

// Rango por fecha de inicio programado. Las claves de Sequelize (Op.gte, Op.lte)
// son símbolos: no se pueden contar con Object.keys.
function rangeOf(query) {
  if (!query.from && !query.to) return null;
  const range = {};
  if (query.from) range[Op.gte] = new Date(query.from);
  if (query.to) range[Op.lte] = new Date(query.to);
  return range;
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
  return serializeSettings(await loadSettings());
}

// C04 y C74: el admin edita la tolerancia y los umbrales de ubicación atrasada
// y perdida; no recalcula estados ya registrados (atrasos marcados, ubicación),
// pero la puntualidad se calcula en cada consulta con la tolerancia vigente,
// así que cambia también para el histórico. El radio de paso y la
// distancia mínima de solicitud quedan de solo lectura (supuesto, README).
export async function updateOperationSettings(changes, adminUser) {
  // Bloquear la fila serializa los PUT simultáneos: el segundo valida contra
  // el valor ya confirmado del primero y no deja el par lost <= stale.
  const result = await sequelize.transaction(async (transaction) => {
    const settings = await loadSettings({
      transaction,
      lock: transaction.LOCK.NO_KEY_UPDATE,
      order: [['id', 'ASC']],
    });
    const stale = changes.staleLocationSeconds ?? settings.staleLocationSeconds;
    const lost = changes.lostLocationSeconds ?? settings.lostLocationSeconds;
    if (lost <= stale) {
      throw new ValidationError('La ubicación perdida debe ser posterior a la atrasada', [
        {
          path: 'lostLocationSeconds',
          message: `Debe ser mayor que staleLocationSeconds (${stale})`,
        },
      ]);
    }
    await settings.update({ ...changes, updatedBy: adminUser.id }, { transaction });
    return serializeSettings(settings);
  });
  logger.info(
    `operation_settings actualizado por admin ${adminUser.id}: ${Object.keys(changes).join(', ')} (C04, C74)`,
  );
  return result;
}

// C78: cumplimiento (completados sobre completados + cancelados), puntualidad
// (inicios dentro de la tolerancia, C62/C74), atraso promedio, activos ahora,
// incidencias por estado y gravedad, sin registro pendiente y desvíos.
export async function metrics(query) {
  const settings = await loadSettings();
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
    attributes: ['id', 'lineId', 'estimatedDurationS'],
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

  // C78: tiempo real frente al estimado, solo con viajes finalizados que
  // iniciaron y terminaron y cuyo recorrido tiene duración estimada (C35).
  const measured = finished.filter(
    (trip) => trip.actualStart && trip.actualEnd && trip.Route?.estimatedDurationS,
  );
  const durationVsEstimate = {
    sampleSize: measured.length,
    averageActualMin: average(
      measured.map((trip) => (trip.actualEnd - trip.actualStart) / MS_PER_MINUTE),
    ),
    averageEstimatedMin: average(
      measured.map((trip) => trip.Route.estimatedDurationS / SECONDS_PER_MINUTE),
    ),
  };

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

  // Viajes en curso ahora y los vehículos distintos que los realizan.
  const activeTrips = await Trip.findAll({
    where: { status: 'IN_PROGRESS' },
    attributes: ['id'],
    include: [
      { model: Shift, required: true, attributes: ['vehicleId'] },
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
      activeNow: activeTrips.length,
      vehiclesActive: new Set(activeTrips.map((trip) => trip.Shift.vehicleId)).size,
      durationVsEstimate,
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

const OVERVIEW_MONTHS = 12;
const TOP_REQUESTED_STOPS = 8;

// Altas de pasajeros por mes calendario de BUSINESS_TIMEZONE desde firstMonth.
// En PostgreSQL agrupa en SQL (created_at es timestamptz, AT TIME ZONE lo pasa a
// hora local con horario de verano). SQLite no maneja zonas horarias: agrupa en JS.
async function passengerSignupsByMonth(passengerWhere, firstMonth) {
  const where = { ...passengerWhere, createdAt: { [Op.gte]: firstMonth.toJSDate() } };
  if (sequelize.getDialect() === 'postgres') {
    const month = literal(
      `to_char("created_at" AT TIME ZONE ${sequelize.escape(BUSINESS_TIMEZONE)}, 'YYYY-MM')`,
    );
    const rows = await User.findAll({
      where,
      attributes: [
        [month, 'month'],
        [fn('COUNT', col('id')), 'count'],
      ],
      group: [month],
      raw: true,
    });
    return new Map(rows.map((row) => [row.month, Number(row.count)]));
  }
  const counts = new Map();
  for (const passenger of await User.findAll({ where, attributes: ['createdAt'] })) {
    const month = DateTime.fromJSDate(passenger.createdAt)
      .setZone(BUSINESS_TIMEZONE)
      .toFormat('yyyy-MM');
    counts.set(month, (counts.get(month) ?? 0) + 1);
  }
  return counts;
}

// Resumen del panel web: paraderos por estado y sector, pasajeros (altas por mes
// en BUSINESS_TIMEZONE, los últimos 12 meses con el actual, con ceros), los
// paraderos más solicitados y las líneas activas.
export async function overview(now = new Date()) {
  const thisMonth = DateTime.fromJSDate(now).setZone(BUSINESS_TIMEZONE).startOf('month');
  const firstMonth = thisMonth.minus({ months: OVERVIEW_MONTHS - 1 });

  const stops = await Stop.findAll({ attributes: ['isActive', 'sector'] });
  const bySector = Object.fromEntries(STOP_SECTOR.map((sector) => [sector, 0]));
  for (const stop of stops) bySector[stop.sector] += 1;
  const active = stops.filter((stop) => stop.isActive).length;

  const passengerWhere = { role: 'PASSENGER' };
  const byMonth = new Map(
    Array.from({ length: OVERVIEW_MONTHS }, (_, index) => [
      firstMonth.plus({ months: index }).toFormat('yyyy-MM'),
      0,
    ]),
  );
  const signups = await passengerSignupsByMonth(passengerWhere, firstMonth);
  for (const [month, count] of signups) {
    if (byMonth.has(month)) byMonth.set(month, count);
  }

  const requestCount = fn('COUNT', col('id'));
  const topRows = await StopRequest.findAll({
    attributes: [
      [col('stop_id'), 'stopId'],
      [requestCount, 'count'],
    ],
    group: [col('stop_id')],
    order: [
      [requestCount, 'DESC'],
      [col('stop_id'), 'ASC'],
    ],
    limit: TOP_REQUESTED_STOPS,
    raw: true,
  });
  const topStops = new Map(
    (await Stop.findAll({ where: { id: topRows.map((row) => row.stopId) } })).map((stop) => [
      stop.id,
      stop,
    ]),
  );

  return {
    stops: { total: stops.length, active, inactive: stops.length - active, bySector },
    passengers: {
      total: await User.count({ where: passengerWhere }),
      newThisMonth: await User.count({
        where: { ...passengerWhere, createdAt: { [Op.gte]: thisMonth.toJSDate() } },
      }),
    },
    passengersByMonth: [...byMonth].map(([month, count]) => ({ month, count })),
    topRequestedStops: topRows.map((row) => {
      const stop = topStops.get(row.stopId);
      return {
        stopId: row.stopId,
        code: stop.code,
        name: stop.name,
        sector: stop.sector,
        count: Number(row.count),
      };
    }),
    stopRequests: {
      total: await StopRequest.count(),
      thisMonth: await StopRequest.count({
        where: { requestedAt: { [Op.gte]: thisMonth.toJSDate() } },
      }),
    },
    linesActive: await Line.count({ where: { status: 'ACTIVE' } }),
  };
}
