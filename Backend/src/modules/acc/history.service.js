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

function serialize(linkage) {
  const line = linkage.Trip?.Route?.Line ?? null;
  return {
    linkageId: linkage.id,
    linkedAt: linkage.linkedAt,
    unlinkedAt: linkage.unlinkedAt,
    endReason: linkage.endReason,
    line: line ? { id: line.id, code: line.code, name: line.name, color: line.color } : null,
    direction: linkage.Trip?.Route?.direction ?? null,
    requests: (linkage.StopRequests ?? []).map((request) => ({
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

  const { rows, count } = await Linkage.findAndCountAll({
    where,
    include: [
      {
        model: Trip,
        required: true,
        include: [{ model: Route, include: [{ model: Line }] }],
      },
      { model: StopRequest, include: [{ model: Stop }] },
    ],
    order: [
      ['linkedAt', 'DESC'],
      // Solicitudes de cada viaje de la más antigua a la más reciente: sin este
      // orden SQLite las entrega por inserción, pero PostgreSQL no garantiza ninguno.
      [{ model: StopRequest }, 'requestedAt', 'ASC'],
      [{ model: StopRequest }, 'id', 'ASC'],
    ],
    limit: pageSize,
    offset: (page - 1) * pageSize,
    subQuery: false,
    distinct: true,
  });

  return { items: rows.map(serialize), total: count, page, pageSize };
}
