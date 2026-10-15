import { randomUUID } from 'node:crypto';

// Identificador único por solicitud, para cruzar respuestas con los logs.
export function requestId(req, res, next) {
  req.id = randomUUID();
  res.setHeader('X-Request-Id', req.id);
  next();
}
