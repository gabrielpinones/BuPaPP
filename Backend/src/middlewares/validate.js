import { ZodError } from 'zod';
import { ValidationError } from '../shared/errors.js';

export function zodDetails(error) {
  return error.issues.map((issue) => ({ path: issue.path.join('.'), message: issue.message }));
}

// Valida params/query/body con esquemas zod. El resultado ya tipado y con
// valores por defecto aplicados queda en req.validated (req.query de Express
// es de solo lectura, por eso no se reasignan los objetos originales).
export const validate =
  (schemas = {}) =>
  (req, _res, next) => {
    try {
      const validated = {};
      for (const key of ['params', 'query', 'body']) {
        const schema = schemas[key];
        validated[key] = schema ? schema.parse(req[key]) : req[key];
      }
      req.validated = validated;
      next();
    } catch (err) {
      if (err instanceof ZodError) {
        return next(new ValidationError('La solicitud no es válida', zodDetails(err)));
      }
      next(err);
    }
  };
