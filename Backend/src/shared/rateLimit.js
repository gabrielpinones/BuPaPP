import { RATE_LIMIT } from '../config/constants.js';
import { AppError } from './errors.js';

// Límite de solicitudes por IP en rutas sensibles (convención de seguridad):
// ventana fija en memoria. Suficiente para un backend de curso con un solo
// proceso; una instalación multi-instancia necesitaría un almacén compartido.

const WINDOW_MS = RATE_LIMIT.WINDOW_MINUTES * 60 * 1000;
const hits = new Map();

setInterval(() => {
  const cutoff = Date.now() - WINDOW_MS;
  for (const [key, timestamp] of hits) {
    if (timestamp < cutoff) hits.delete(key);
  }
}, WINDOW_MS).unref();

// Reinicia los contadores (lo usa la suite de pruebas entre casos).
export function clearRateLimits() {
  hits.clear();
}

export function rateLimit({ keyPrefix = 'rl' } = {}) {
  return (req, _res, next) => {
    const ip = req.ip || req.socket.remoteAddress || 'desconocida';
    const key = `${keyPrefix}:${ip}`;
    const now = Date.now();
    const windowStart = hits.get(`${key}:window`) ?? now;
    if (now - windowStart >= WINDOW_MS) {
      hits.set(`${key}:window`, now);
      hits.set(`${key}:count`, 1);
      return next();
    }
    const count = (hits.get(`${key}:count`) ?? 0) + 1;
    hits.set(`${key}:count`, count);
    if (count > RATE_LIMIT.MAX_REQUESTS) {
      return next(
        new AppError(
          429,
          'RATE_LIMITED',
          'Demasiadas solicitudes; inténtalo de nuevo en unos minutos',
        ),
      );
    }
    return next();
  };
}
