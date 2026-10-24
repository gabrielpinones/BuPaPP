import { logger } from '../config/logger.js';

// Los enlaces de correo (recuperación y activación) llevan el token en la URL:
// se oculta antes de registrar la ruta.
export function redactUrl(url) {
  return url.replace(/([?&]token=)[^&#]*/gi, '$1[oculto]');
}

// Registra método, ruta, estado y duración. Nunca cuerpos ni encabezados,
// para no filtrar credenciales ni códigos a los logs.
export function requestLogger(req, res, next) {
  const start = process.hrtime.bigint();
  res.on('finish', () => {
    const durationMs = Math.round(Number(process.hrtime.bigint() - start) / 1e6);
    logger.http('solicitud', {
      requestId: req.id,
      method: req.method,
      url: redactUrl(req.originalUrl),
      status: res.statusCode,
      durationMs,
    });
  });
  next();
}
