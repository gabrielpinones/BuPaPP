import { NotFoundError } from '../shared/errors.js';

// Cualquier ruta no registrada termina aquí con el formato de error oficial.
export function notFound(req, _res, next) {
  next(new NotFoundError(`Ruta no encontrada: ${req.method} ${req.originalUrl}`));
}
