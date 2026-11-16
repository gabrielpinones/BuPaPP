import { RATE_LIMIT } from '../config/constants.js';
import { AppError } from './errors.js';

// Límite de solicitudes por IP en rutas sensibles (convención de seguridad):
// ventana fija en memoria. Suficiente para un backend de curso con un solo
// proceso; una instalación multi-instancia necesitaría un almacén compartido.

const WINDOW_MS = RATE_LIMIT.WINDOW_MINUTES * 60 * 1000;
// Una entrada por prefijo e IP: cuándo abrió su ventana y cuántas solicitudes cuenta.
const hits = new Map();

setInterval(() => {
  const cutoff = Date.now() - WINDOW_MS;
  for (const [key, entry] of hits) {
    if (entry.windowStart < cutoff) hits.delete(key);
  }
}, WINDOW_MS).unref();

// Reinicia los contadores (lo usa la suite de pruebas entre casos).
export function clearRateLimits() {
  hits.clear();
}

// maxRequests: tope por IP en la ventana. Con countFailuresOnly, las solicitudes
// que terminan bien (código menor que 400) devuelven su cupo al responder: así
// el tope limita los intentos fallidos (adivinar un código) sin frenar el uso
// normal. El cupo se toma antes de ejecutar la ruta, de modo que una ráfaga de
// intentos simultáneos no lo esquiva. Con keyBy(req) el tope es por la clave que
// devuelva (p. ej. la sesión) en vez de por IP: va después de autenticar.
export function rateLimit({
  keyPrefix = 'rl',
  maxRequests = RATE_LIMIT.MAX_REQUESTS,
  countFailuresOnly = false,
  keyBy = null,
} = {}) {
  return (req, res, next) => {
    const subject = keyBy ? keyBy(req) : req.ip || req.socket.remoteAddress || 'desconocida';
    const key = `${keyPrefix}:${subject}`;
    const now = Date.now();
    let entry = hits.get(key);
    if (!entry || now - entry.windowStart >= WINDOW_MS) {
      entry = { windowStart: now, count: 0 };
      hits.set(key, entry);
    }
    entry.count += 1;
    if (entry.count > maxRequests) {
      return next(
        new AppError(
          429,
          'RATE_LIMITED',
          'Demasiadas solicitudes; inténtalo de nuevo en unos minutos',
        ),
      );
    }
    if (countFailuresOnly) {
      res.on('finish', () => {
        if (res.statusCode < 400) entry.count -= 1;
      });
    }
    return next();
  };
}
