import { DEFAULT_PAGE_SIZE, MAX_PAGE_SIZE } from '../config/constants.js';

// Listas paginadas con el formato oficial: { items, total, page, pageSize }.
// Valores fuera de rango se acotan en vez de rechazarse (opción conservadora).
export function parsePagination(query = {}) {
  const page = Math.max(1, Number.parseInt(query.page, 10) || 1);
  const pageSize = Math.min(
    MAX_PAGE_SIZE,
    Math.max(1, Number.parseInt(query.pageSize, 10) || DEFAULT_PAGE_SIZE),
  );
  return { page, pageSize, limit: pageSize, offset: (page - 1) * pageSize };
}

export function toPagedList(items, total, { page, pageSize }) {
  return { items, total, page, pageSize };
}
