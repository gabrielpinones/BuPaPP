import { ZodError } from 'zod';
import { logger } from '../config/logger.js';
import { AppError, ValidationError } from '../shared/errors.js';
import { zodDetails } from './validate.js';

// Traduce errores conocidos a AppError; el resto se responde como 500 genérico
// sin filtrar el mensaje interno al cliente.
function normalize(err) {
  if (err instanceof AppError) return err;
  if (err instanceof ZodError) {
    return new ValidationError('La solicitud no es válida', zodDetails(err));
  }
  // body-parser: JSON mal formado o cuerpo demasiado grande
  if (err?.type === 'entity.parse.failed' || (err instanceof SyntaxError && err.status === 400)) {
    return new ValidationError('El cuerpo de la solicitud no es JSON válido');
  }
  if (err?.type === 'entity.too.large') {
    return new AppError(
      413,
      'PAYLOAD_TOO_LARGE',
      'El cuerpo de la solicitud supera el tamaño permitido',
    );
  }
  if (err?.name === 'SequelizeUniqueConstraintError') {
    return new AppError(409, 'CONFLICT', 'Ya existe un registro con esos datos');
  }
  // Una FK RESTRICT que el servicio no revisó antes de borrar (favoritos, paraderos de viajes
  // pasados): el registro sigue en uso.
  if (err?.name === 'SequelizeForeignKeyConstraintError') {
    return new AppError(
      409,
      'IN_USE',
      'Está en uso en otros registros y no se puede eliminar; solo se desactiva',
    );
  }
  return null;
}

export function errorHandler(err, req, res, _next) {
  const known = normalize(err);
  if (!known) {
    logger.error('Error no controlado', { requestId: req.id, stack: err.stack });
    return res.status(500).json({
      error: { code: 'INTERNAL_ERROR', message: 'Error interno del servidor' },
    });
  }
  const log = known.status >= 500 ? logger.error : logger.warn;
  log.call(logger, known.message, { requestId: req.id, code: known.code, status: known.status });
  res.status(known.status).json({
    error: { code: known.code, message: known.message, details: known.details },
  });
}
