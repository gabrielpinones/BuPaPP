import { Op } from 'sequelize';
import { DateTime } from 'luxon';
import { Linkage, Line, Route, Stop, StopRequest, Trip } from '../../db/models/index.js';
import { BUSINESS_TIMEZONE, DEFAULT_PAGE_SIZE, MAX_PAGE_SIZE } from '../../config/constants.js';

// Historial personal (ACC-07, C31, C32): un registro por viaje vinculado,
// con sus solicitudes. El destino solicitado no se presenta como bajada
// confirmada; sin solicitud el registro viaja con requests vacío.

function santiagoDayRange(from, to) {
  const start = DateTime.fromISO(`${from}T00:00:00`, { zone: BUSINESS_TIMEZONE });
  const end = DateTime.fromISO(`${to}T23:59:59.999`, { zone: BUSINESS_TIMEZONE });
  if (!start.isValid || !end.isValid || end < start) return null;
  return { linkedAt: { [Op.between]: [start.toUTC().toJSDate(), end.toUTC().toJSDate()] } };
}

function serialize(linkage, requests) {
  const line = linkage.Trip?.Route?.Line ?? null;
  return {
    linkageId: linkage.id,
    linkedAt: linkage.linkedAt,
    unlinkedAt: linkage.unlinkedAt,
    endReason: linkage.endReason,
    line: line ? { id: line.id, code: line.code, name: line.name, color: line.color } : null,
    direction: linkage.Trip?.Route?.direction ?? null,
    requests: requests.map((request) => ({
      id: request.id,
      status: request.status,
      closeReason: request.closeReason,
      requestedAt: request.requestedAt,
      closedAt: request.closedAt,
      stop: request.Stop
        ? { id: request.Stop.id, code: request.Stop.code, name: request.Stop.name }
        : null,
    })),
  };
}

export async function listHistory(user, query) {
  const page = Math.max(1, Number.parseInt(query.page, 10) || 1);
  const pageSize = Math.min(
    MAX_PAGE_SIZE,
    Math.max(1, Number.parseInt(query.pageSize, 10) || DEFAULT_PAGE_SIZE),
  );

  const where = { userId: user.id };
  if (query.from && query.to) {
    const range = santiagoDayRange(query.from, query.to);
    if (range) Object.assign(where, range);
  }
  if (query.lineId) {
    where['$Trip.Route.line_id$'] = query.lineId;
  }

  // Primero se pagina por vinculación, con solo las uniones a un registro (viaje,
  // recorrido y línea): unir las solicitudes en la misma consulta hacía que el
  // LIMIT contara filas de vinculación por solicitud, y una página traía menos
  // entradas que pageSize y el total no cuadraba con las páginas.
  const { rows, count } = await Linkage.findAndCountAll({
    where,
    include: [
      {
        model: Trip,
        required: true,
        include: [{ model: Route, include: [{ model: Line }] }],
      },
    ],
    order: [
      ['linkedAt', 'DESC'],
      ['id', 'DESC'], // desempate: sin él, dos vinculaciones a la misma hora pueden cambiar de página
    ],
    limit: pageSize,
    offset: (page - 1) * pageSize,
    subQuery: false,
  });

  // Después, las solicitudes de las vinculaciones de la página, de la más antigua
  // a la más reciente (PostgreSQL no garantiza ningún orden si no se pide).
  const requests = await StopRequest.findAll({
    where: { linkageId: rows.map((linkage) => linkage.id) },
    include: [{ model: Stop }],
    order: [
      ['requestedAt', 'ASC'],
      ['id', 'ASC'],
    ],
  });
  const byLinkage = Map.groupBy(requests, (request) => request.linkageId);

  return {
    items: rows.map((linkage) => serialize(linkage, byLinkage.get(linkage.id) ?? [])),
    total: count,
    page,
    pageSize,
  };
}
