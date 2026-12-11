import { DateTime } from 'luxon';
import { Line, Route, RouteSchedule, RouteStop, Stop } from '../../db/models/index.js';
import { BUSINESS_TIMEZONE } from '../../config/constants.js';
import { ConflictError, NotFoundError } from '../../shared/errors.js';
import { notifyFavoriteLine } from '../ntf/events.js';

// Líneas y recorridos (RED-01, C34, C37). El listado muestra inicio y
// término del recorrido de ida y si la línea está «en horario» según la hora
// de Chile; las líneas desactivadas no aparecen (RED-01) y las suspendidas
// se entregan con su motivo para el aviso.

function orderedStops(route) {
  return (route.RouteStops ?? [])
    .slice()
    .sort((a, b) => a.stopOrder - b.stopOrder)
    .map((routeStop) => ({
      stopOrder: routeStop.stopOrder,
      stop: routeStop.Stop
        ? {
            id: routeStop.Stop.id,
            code: routeStop.Stop.code,
            name: routeStop.Stop.name,
            latitude: routeStop.Stop.latitude,
            longitude: routeStop.Stop.longitude,
            isActive: routeStop.Stop.isActive,
          }
        : null,
    }));
}

function serializeSchedule(schedule) {
  // SQLite devuelve TIME como 'HH:MM:SS'; la API expone 'HH:MM'.
  const cut = (value) => String(value).slice(0, 5);
  return {
    dayOfWeek: schedule.dayOfWeek,
    startTime: cut(schedule.startTime),
    endTime: cut(schedule.endTime),
  };
}

function serializeRoute(route, { withStops }) {
  const base = {
    id: route.id,
    direction: route.direction,
    isActive: route.isActive,
    geometryStatus: route.geometryStatus,
    geometry: route.geometry,
    distanceM: route.distanceM,
    estimatedDurationS: route.estimatedDurationS,
    schedules: (route.RouteSchedules ?? [])
      .slice()
      .sort((a, b) => a.dayOfWeek - b.dayOfWeek)
      .map(serializeSchedule),
  };
  if (withStops) base.stops = orderedStops(route);
  return base;
}

// ¿Algún recorrido de la línea está dentro de su horario hoy (hora de Chile)?
function computeInServiceNow(routes) {
  const local = DateTime.now().setZone(BUSINESS_TIMEZONE);
  const dayOfWeek = local.weekday % 7; // Luxon: lun=1..dom=7 → JS: dom=0..sáb=6
  const nowHm = local.toFormat('HH:mm:ss');
  return routes.some((route) =>
    (route.RouteSchedules ?? []).some(
      (schedule) =>
        schedule.dayOfWeek === dayOfWeek &&
        String(schedule.startTime) <= nowHm &&
        nowHm <= String(schedule.endTime),
    ),
  );
}

function endpointsOf(routes) {
  const outbound = routes.find((route) => route.direction === 'OUTBOUND');
  const stops = outbound ? orderedStops(outbound) : [];
  const pick = (entry) => (entry?.stop ? { code: entry.stop.code, name: entry.stop.name } : null);
  return { start: pick(stops[0]), end: pick(stops[stops.length - 1]) };
}

// Horarios y paraderos van en consultas aparte (separate): unidos en una sola,
// cada fila repetía la geometría del recorrido por horario x paradero. Solo el
// detalle de la línea la serializa; el listado no la trae.
function lineInclude({ withGeometry = false } = {}) {
  return [
    {
      model: withGeometry ? Route.scope('withGeometry') : Route,
      include: [
        { model: RouteSchedule, separate: true },
        { model: RouteStop, separate: true, include: [{ model: Stop }] },
      ],
    },
  ];
}

// El público ve las líneas activas y suspendidas; el admin también las desactivadas,
// para poder reactivarlas.
const PUBLIC_STATUSES = ['ACTIVE', 'SUSPENDED'];

export async function listLines({ statuses = PUBLIC_STATUSES } = {}) {
  const lines = await Line.findAll({
    where: { status: statuses },
    include: lineInclude(),
    order: [['code', 'ASC']],
  });
  return lines.map((line) => ({
    id: line.id,
    code: line.code,
    name: line.name,
    color: line.color,
    status: line.status,
    statusReason: line.statusReason,
    expectedResumeAt: line.expectedResumeAt,
    inServiceNow: computeInServiceNow(line.Routes),
    endpoints: endpointsOf(line.Routes),
    // El listado trae solo lo necesario para elegir recorrido.
    routes: line.Routes.map((route) => ({
      id: route.id,
      direction: route.direction,
      isActive: route.isActive,
      geometryStatus: route.geometryStatus,
    })),
  }));
}

export async function getLine(id, { statuses = PUBLIC_STATUSES } = {}) {
  const line = await Line.findOne({
    where: { id, status: statuses },
    include: lineInclude({ withGeometry: true }),
  });
  if (!line) throw new NotFoundError('La línea no existe');
  return {
    id: line.id,
    code: line.code,
    name: line.name,
    color: line.color,
    status: line.status,
    statusReason: line.statusReason,
    expectedResumeAt: line.expectedResumeAt,
    inServiceNow: computeInServiceNow(line.Routes),
    routes: line.Routes.map((route) => serializeRoute(route, { withStops: true })),
  };
}

// Suspensión y reactivación (C37): el admin indica el motivo y, si quiere,
// una fecha estimada de reanudación solo informativa.
export async function suspendLine(id, { reason, expectedResumeAt }) {
  const line = await Line.findByPk(id);
  if (!line) throw new NotFoundError('La línea no existe');
  if (line.status === 'SUSPENDED') {
    throw new ConflictError('La línea ya está suspendida');
  }
  if (line.status === 'INACTIVE') {
    throw new ConflictError('La línea está desactivada; reactívala antes de suspenderla');
  }
  line.status = 'SUSPENDED';
  line.statusReason = reason;
  line.expectedResumeAt = expectedResumeAt ? new Date(expectedResumeAt) : null;
  await line.save();
  // C67: suspender avisa a quienes tienen la línea en favoritos.
  await notifyFavoriteLine(line, {
    kind: 'FAVORITE_LINE_SUSPENDED',
    reason,
    expectedResumeAt: line.expectedResumeAt,
  });
  return summarize(line);
}

export async function reactivateLine(id) {
  const line = await Line.findByPk(id);
  if (!line) throw new NotFoundError('La línea no existe');
  // Se reactiva tanto una línea suspendida (C37) como una desactivada (ADM-01).
  if (line.status === 'ACTIVE') {
    throw new ConflictError('La línea ya está activa');
  }
  const wasSuspended = line.status === 'SUSPENDED';
  line.status = 'ACTIVE';
  line.statusReason = null;
  line.expectedResumeAt = null;
  await line.save();
  // C67: reactivar avisa solo si estaba suspendida; una línea desactivada
  // estaba oculta para los usuarios.
  if (wasSuspended) await notifyFavoriteLine(line, { kind: 'FAVORITE_LINE_REACTIVATED' });
  return summarize(line);
}

function summarize(line) {
  return {
    id: line.id,
    code: line.code,
    status: line.status,
    statusReason: line.statusReason,
    expectedResumeAt: line.expectedResumeAt,
  };
}
