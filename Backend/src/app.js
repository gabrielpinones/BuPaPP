import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import swaggerUi from 'swagger-ui-express';
import { env } from './config/env.js';
import { openapiDocument } from './docs/openapi.js';
import { requestId } from './middlewares/requestId.js';
import { requestLogger } from './middlewares/requestLogger.js';
import { notFound } from './middlewares/notFound.js';
import { errorHandler } from './middlewares/errorHandler.js';

export function createApp() {
  const app = express();
  app.disable('x-powered-by');

  // helmet en toda la API; en /api/docs se desactiva la CSP porque
  // Swagger UI usa scripts y estilos en línea.
  const helmetApi = helmet();
  app.use((req, res, next) =>
    req.path.startsWith('/api/docs') ? next() : helmetApi(req, res, next),
  );

  app.use(cors({ origin: env.CORS_ORIGIN === '*' ? '*' : env.CORS_ORIGIN.split(',') }));
  app.use(express.json({ limit: env.BODY_LIMIT }));
  app.use(requestId);
  app.use(requestLogger);

  app.get('/api/v1/health', (_req, res) => {
    res.json({
      status: 'ok',
      uptimeSeconds: Math.round(process.uptime()),
      timestamp: new Date().toISOString(),
    });
  });

  app.use(
    '/api/docs',
    helmet({ contentSecurityPolicy: false }),
    swaggerUi.serve,
    swaggerUi.setup(openapiDocument, { customSiteTitle: 'VoyBus API · Documentación' }),
  );

  // Los routers de los módulos (acc, red, via, veh, adm, ntf) se montan aquí
  // bajo /api/v1 y /api/v1/admin en sus respectivas fases.

  app.use(notFound);
  app.use(errorHandler);
  return app;
}
