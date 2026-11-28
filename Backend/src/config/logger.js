import winston from 'winston';
import { env } from './env.js';

// Nunca registrar contraseñas, tokens, códigos de verificación ni secretos:
// los middlewares solo registran método, ruta, estado y tiempos.
const isProduction = env.NODE_ENV === 'production';

export const logger = winston.createLogger({
  level: env.LOG_LEVEL,
  format: winston.format.combine(
    winston.format.timestamp(),
    winston.format.errors({ stack: true }),
    isProduction ? winston.format.json() : winston.format.simple(),
  ),
  transports: [new winston.transports.Console()],
});
