import { Op } from 'sequelize';
import {
  Driver,
  FavoriteLine,
  Incident,
  Line,
  Linkage,
  Route,
  Shift,
  Stop,
  Trip,
  TripStop,
  User,
  Vehicle,
} from '../../db/models/index.js';
import { sequelize } from '../../db/connection.js';
import { AppError, ConflictError, NotFoundError } from '../../shared/errors.js';
import { parsePagination, toPagedList } from '../../shared/pagination.js';
import { logger } from '../../config/logger.js';
import { notifyGuests, notifyUsers } from '../ntf/service.js';

// Incidencias y revisión de paraderos sin registro (ADM-04, ADM-05; C03,
// C61, C73, C80). La incidencia la reporta el conductor y solo avisa al admin;
// el admin la revisa, la resuelve y decide escalarla a los conductores del
// recorrido y a los pasajeros. Marcar el aviso como leído no cambia el estado
// de la incidencia (C73): los estados solo cambian aquí.

const incidentSummary = (incident) => ({
  id: incident.id,
  type: incident.type,
  severity: incident.severity,
  description: incident.description,
  photoUrl: incident.photoUrl,
  status: incident.status,
  adminNote: incident.adminNote,
  driverId: incident.driverId,
  driverName: incident.Driver?.User?.name ?? null,
  vehicleId: incident.vehicleId,
  vehicleIdentifier: incident.Vehicle?.identifier ?? null,
  tripId: incident.tripId,
  routeId: incident.Trip?.routeId ?? null,
  lineId: incident.Trip?.Route?.lineId ?? null,
  lineCode: incident.Trip?.Route?.Line?.code ?? null,
  reportedAt: incident.reportedAt,
  reviewedAt: incident.reviewedAt,
  resolvedAt: incident.resolvedAt,
  driversNotifiedAt: incident.driversNotifiedAt,
  passengersNotifiedAt: incident.passengersNotifiedAt,
});

const incidentInclude = [
  {
    model: Driver,
    required: false,
    attributes: ['userId'],
    include: [{ model: User, required: false, attributes: ['id', 'name'] }],
  },
  { model: Vehicle, required: false, attributes: ['id', 'identifier'] },
  {
    model: Trip,
    required: false,
    attributes: ['id', 'routeId'],
    include: [
      {
        model: Route,
        required: false,
        attributes: ['id', 'lineId'],
        include: [{ model: Line, required: false, attributes: ['id', 'code'] }],
      },
    ],
  },
];

async function loadIncident(incidentId) {
  const incident = await Incident.findByPk(incidentId, { include: incidentInclude });
  if (!incident) throw new NotFoundError('La incidencia no existe');
  return incident;
}

export async function listIncidents(query) {
  const { page, pageSize, limit, offset } = parsePagination(query);
  const where = {};
  if (query.status) where.status = query.status;
  if (query.severity) where.severity = query.severity;
  if (query.type) where.type = query.type;
  const { rows, count } = await Incident.findAndCountAll({
    where,
    include: incidentInclude,
    // Abiertas primero, luego revisadas y resueltas (ciclo de vida); el orden
    // alfabético del ENUM no sirve en SQLite. Comillas dobles: valen en SQLite
    // y en PostgreSQL.
    order: [
      [
        sequelize.literal(
          `CASE "Incident"."status" WHEN 'OPEN' THEN 0 WHEN 'REVIEWED' THEN 1 ELSE 2 END`,
        ),
        'ASC',
      ],
      ['reportedAt', 'DESC'],
    ],
    limit,
    offset,
  });
  return toPagedList(rows.map(incidentSummary), count, { page, pageSize });
}

export async function getIncident(incidentId) {
  return incidentSummary(await loadIncident(incidentId));
}

// C73: el admin pasa ABIERTA → REVISADA con nota opcional.
export async function reviewIncident(incidentId, { adminNote }, adminUser) {
  const incident = await loadIncident(incidentId);
  if (incident.status !== 'OPEN') {
    throw new AppError(
      409,
      'INCIDENT_NOT_OPEN',
      'Solo una incidencia abierta se marca como revisada',
    );
  }
  await incident.update({
    status: 'REVIEWED',
    reviewedBy: adminUser.id,
    reviewedAt: new Date(),
    adminNote: adminNote ?? incident.adminNote,
  });
  return incidentSummary(incident);
}

// Se resuelve desde REVISADA o directo desde ABIERTA (ciclo de vida).
export async function resolveIncident(incidentId, { adminNote }, adminUser) {
  const incident = await loadIncident(incidentId);
  if (incident.status === 'RESOLVED') {
    throw new ConflictError('La incidencia ya está resuelta');
  }
  await incident.update({
    status: 'RESOLVED',
    resolvedAt: new Date(),
    adminNote: adminNote ?? incident.adminNote,
    reviewedBy: incident.reviewedBy ?? adminUser.id,
    reviewedAt: incident.reviewedAt ?? new Date(),
  });
  return incidentSummary(incident);
}

// Una incidencia resuelta ya no amerita avisos, y un segundo aviso repetiría
// el mismo mensaje a la misma gente.
function assertNotifiable(incident, notifiedAt, audience) {
  if (incident.status === 'RESOLVED') {
    throw new AppError(
      409,
      'INCIDENT_RESOLVED',
      'La incidencia ya está resuelta; no se envían avisos',
    );
  }
  if (notifiedAt) {
    throw new AppError(409, 'ALREADY_NOTIFIED', `Ya se avisó a los ${audience} de esta incidencia`);
  }
}

// C61: escalamiento a los otros conductores del recorrido. «Recorrido» es la
// ruta del viaje de la incidencia (un sentido de la línea): alcanza solo a
// quienes tienen un viaje en curso en esa misma ruta. Sin viaje asociado no hay
// recorrido de qué avisar (409).
export async function notifyDrivers(incidentId, adminUser) {
  const incident = await loadIncident(incidentId);
  assertNotifiable(incident, incident.driversNotifiedAt, 'conductores');
  if (!incident.tripId) {
    throw new AppError(
      409,
      'INCIDENT_WITHOUT_TRIP',
      'Esta incidencia no tiene viaje asociado; no hay un recorrido del que avisar a conductores (C61)',
    );
  }
  const trip = await Trip.findByPk(incident.tripId);
  const activeTrips = await Trip.findAll({
    where: { routeId: trip.routeId, status: 'IN_PROGRESS' },
    include: [{ model: Shift, required: true, attributes: ['driverId'] }],
  });
  // No se avisa al conductor que reportó.
  const driverIds = [
    ...new Set(
      activeTrips
        .map((active) => active.Shift.driverId)
        .filter((driverId) => driverId !== incident.driverId),
    ),
  ];
  if (driverIds.length === 0) {
    throw new AppError(
      409,
      'NO_DRIVERS_TO_NOTIFY',
      'No hay conductores con viaje en curso en el recorrido de esta incidencia (C61)',
    );
  }
  const notified = await notifyUsers({
    userIds: driverIds,
    type: 'ROUTE_INCIDENT',
    message: `Incidencia ${incident.severity} en tu recorrido: ${incident.description}`,
    payload: { incidentId: incident.id, tripId: incident.tripId },
    relatedType: 'incident',
    relatedId: incident.id,
    dedupKey: `ROUTE_INCIDENT:${incident.id}:drivers`,
  });
  await incident.update({ driversNotifiedAt: new Date() });
  logger.info(
    `Incidencia ${incident.id}: aviso a ${notified} conductores por admin ${adminUser.id} (C61)`,
  );
  return { ...incidentSummary(incident), notifiedCount: notified };
}

// C80: aviso a pasajeros. Destinatarios: vínculos activos a viajes en curso del
// recorrido de la incidencia (usuarios e invitados) y usuarios con la línea en
// favoritos (los favoritos son por línea, C25).
export async function notifyPassengers(incidentId, adminUser) {
  const incident = await loadIncident(incidentId);
  assertNotifiable(incident, incident.passengersNotifiedAt, 'pasajeros');
  if (!incident.tripId) {
    throw new AppError(
      409,
      'INCIDENT_WITHOUT_TRIP',
      'Esta incidencia no tiene viaje asociado; no hay línea de la que avisar a pasajeros (C80)',
    );
  }
  const trip = await Trip.findByPk(incident.tripId, {
    include: [{ model: Route, required: true }],
  });
  const lineId = trip.Route.lineId;
  const activeTrips = await Trip.findAll({
    where: { routeId: trip.routeId, status: 'IN_PROGRESS' },
    attributes: ['id'],
  });
  const linkages = await Linkage.findAll({
    where: { tripId: { [Op.in]: activeTrips.map((active) => active.id) }, unlinkedAt: null },
  });
  const userIds = new Set(linkages.map((linkage) => linkage.userId).filter(Boolean));
  const guestIds = new Set(linkages.map((linkage) => linkage.guestSessionId).filter(Boolean));
  const favorites = await FavoriteLine.findAll({
    where: { lineId },
    include: [{ model: User, required: true, where: { status: 'ACTIVE' } }],
  });
  for (const favorite of favorites) userIds.add(favorite.userId);

  const message =
    `Incidencia ${incident.severity} en la línea ${incident.Trip?.Route?.Line?.code ?? ''}: ${incident.description}`.trim();
  let notified = 0;
  if (userIds.size > 0) {
    notified += await notifyUsers({
      userIds: [...userIds],
      type: 'ROUTE_INCIDENT',
      message,
      payload: { incidentId: incident.id, lineId },
      relatedType: 'incident',
      relatedId: incident.id,
      dedupKey: `ROUTE_INCIDENT:${incident.id}:passengers`,
    });
  }
  if (guestIds.size > 0) {
    notified += await notifyGuests({
      guestSessionIds: [...guestIds],
      type: 'ROUTE_INCIDENT',
      message,
      payload: { incidentId: incident.id, lineId },
      relatedType: 'incident',
      relatedId: incident.id,
      dedupKey: `ROUTE_INCIDENT:${incident.id}:passengers`,
    });
  }
  // Sin destinatarios no hubo aviso: la fecha queda vacía para poder avisar más tarde.
  if (notified > 0) await incident.update({ passengersNotifiedAt: new Date() });
  logger.info(
    `Incidencia ${incident.id}: aviso a ${notified} pasajeros por admin ${adminUser.id} (C80)`,
  );
  return { ...incidentSummary(incident), notifiedCount: notified };
}

// ---------- paraderos sin registro (C03) ----------

const unregisteredSummary = (tripStop) => ({
  id: tripStop.id,
  tripId: tripStop.tripId,
  stopOrder: tripStop.stopOrder,
  passStatus: tripStop.passStatus,
  reviewedBy: tripStop.reviewedBy,
  reviewedAt: tripStop.reviewedAt,
  stop: tripStop.Stop
    ? { id: tripStop.Stop.id, code: tripStop.Stop.code, name: tripStop.Stop.name }
    : null,
  trip: tripStop.Trip
    ? {
        id: tripStop.Trip.id,
        status: tripStop.Trip.status,
        lineId: tripStop.Trip.Route?.lineId ?? null,
        lineCode: tripStop.Trip.Route?.Line?.code ?? null,
        driverId: tripStop.Trip.Shift?.driverId ?? null,
        driverName: tripStop.Trip.Shift?.Driver?.User?.name ?? null,
      }
    : null,
});

export async function listUnregisteredTripStops(query) {
  const { page, pageSize, limit, offset } = parsePagination(query);
  const { rows, count } = await TripStop.findAndCountAll({
    where: { passStatus: 'UNREGISTERED' },
    include: [
      { model: Stop, required: true },
      {
        model: Trip,
        required: true,
        include: [
          {
            model: Route,
            required: true,
            include: [{ model: Line, required: true, attributes: ['id', 'code'] }],
          },
          {
            model: Shift,
            required: true,
            attributes: ['driverId'],
            include: [
              {
                model: Driver,
                required: true,
                include: [{ model: User, required: true, attributes: ['name'] }],
              },
            ],
          },
        ],
      },
    ],
    order: [
      ['reviewedAt', 'ASC NULLS FIRST'], // PostgreSQL deja los NULL al final en ASC
      ['tripId', 'ASC'],
      ['stopOrder', 'ASC'],
    ],
    limit,
    offset,
  });
  return toPagedList(rows.map(unregisteredSummary), count, { page, pageSize });
}

// Revisión del admin: sigue UNREGISTERED (un paso sin registro nunca cuenta
// como superado); solo se marca quién y cuándo lo revisó.
export async function reviewTripStop(tripStopId, adminUser) {
  const tripStop = await TripStop.findByPk(tripStopId);
  if (!tripStop) throw new NotFoundError('El registro de paradero no existe');
  if (tripStop.passStatus !== 'UNREGISTERED') {
    throw new ConflictError('Solo se revisan paraderos marcados como sin registro (C03)');
  }
  if (tripStop.reviewedAt) {
    throw new ConflictError('El paradero sin registro ya fue revisado');
  }
  await tripStop.update({ reviewedBy: adminUser.id, reviewedAt: new Date() });
  return unregisteredSummary(
    await TripStop.findByPk(tripStop.id, {
      include: [
        { model: Stop, required: true },
        {
          model: Trip,
          required: true,
          include: [
            {
              model: Route,
              required: true,
              include: [{ model: Line, required: true, attributes: ['id', 'code'] }],
            },
            {
              model: Shift,
              required: true,
              attributes: ['driverId'],
              include: [
                {
                  model: Driver,
                  required: true,
                  include: [{ model: User, required: true, attributes: ['name'] }],
                },
              ],
            },
          ],
        },
      ],
    }),
  );
}
