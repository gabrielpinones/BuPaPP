import { NotFoundError } from '../shared/errors.js';

// Cualquier ruta no registrada termina aquí con el formato de error oficial. Solo la
// ruta: la consulta puede llevar el token de un enlace de correo, y este mensaje se
// registra y se devuelve en el cuerpo.
export function notFound(req, _res, next) {
  next(new NotFoundError(`Ruta no encontrada: ${req.method} ${req.path}`));
}
