// Clases de error de la API. El errorHandler las serializa con el formato
// oficial: { error: { code, message, details } }. Los mensajes van en español (C28).
export class AppError extends Error {
  constructor(status, code, message, details = undefined) {
    super(message);
    this.name = this.constructor.name;
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export class ValidationError extends AppError {
  constructor(message = 'La solicitud no es válida', details) {
    super(400, 'VALIDATION_ERROR', message, details);
  }
}

export class UnauthorizedError extends AppError {
  constructor(message = 'No autenticado', details) {
    super(401, 'UNAUTHORIZED', message, details);
  }
}

export class ForbiddenError extends AppError {
  constructor(message = 'No tienes permisos para esta acción', details) {
    super(403, 'FORBIDDEN', message, details);
  }
}

export class NotFoundError extends AppError {
  constructor(message = 'Recurso no encontrado', details) {
    super(404, 'NOT_FOUND', message, details);
  }
}

export class ConflictError extends AppError {
  constructor(message = 'Conflicto con el estado actual', details) {
    super(409, 'CONFLICT', message, details);
  }
}
