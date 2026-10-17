import { Op } from 'sequelize';
import { Line, Stop } from '../../db/models/index.js';
import { DEFAULT_PAGE_SIZE } from '../../config/constants.js';

// Búsqueda global (C38): coincidencia parcial por código o nombre, sin
// distinguir mayúsculas ni tildes, sobre la columna normalizada
// search_text. Líneas desactivadas y paraderos inactivos se excluyen.

export function normalizeSearchText(...parts) {
  return parts
    .filter(Boolean)
    .join(' ')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

function contains(term) {
  return { [Op.like]: `%${term.replace(/[%_]/g, '')}%` };
}

export async function search(query) {
  const term = normalizeSearchText(query);
  const [lines, stops] = await Promise.all([
    Line.findAll({
      where: { status: ['ACTIVE', 'SUSPENDED'], searchText: contains(term) },
      order: [['code', 'ASC']],
      limit: DEFAULT_PAGE_SIZE,
    }),
    Stop.findAll({
      where: { isActive: true, searchText: contains(term) },
      order: [['code', 'ASC']],
      limit: DEFAULT_PAGE_SIZE,
    }),
  ]);
  return {
    lines: lines.map((line) => ({
      id: line.id,
      code: line.code,
      name: line.name,
      color: line.color,
      status: line.status,
      statusReason: line.statusReason,
    })),
    stops: stops.map((stop) => ({
      id: stop.id,
      code: stop.code,
      name: stop.name,
      latitude: stop.latitude,
      longitude: stop.longitude,
    })),
  };
}
