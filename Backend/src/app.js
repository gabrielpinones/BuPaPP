import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import swaggerUi from 'swagger-ui-express';
import { env } from './config/env.js';
import { UPLOADS_URL_PREFIX, uploadsRoot } from './shared/uploads.js';
import { openapiDocument } from './docs/openapi.js';
import { requireAuth } from './middlewares/auth.js';
import { requirePhotoAccess } from './middlewares/photoAccess.js';
import { requestId } from './middlewares/requestId.js';
import { requestLogger } from './middlewares/requestLogger.js';
import { notFound } from './middlewares/notFound.js';
import { errorHandler } from './middlewares/errorHandler.js';
import { accRouter } from './modules/acc/index.js';
import { redAdminRouter, redRouter } from './modules/red/index.js';
import { driverGpsRouter, liveAdminRouter, liveRouter } from './modules/gps/index.js';
import { viaRouter } from './modules/via/index.js';
import { driverRouter as driverVehRouter } from './modules/veh/index.js';
import { admRouter } from './modules/adm/index.js';
import { ntfRouter } from './modules/ntf/index.js';

export function createApp() {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', env.TRUST_PROXY);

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

  // Fotos de perfil (C22) e incidencias (C61) reprocesadas, servidas como estáticas
  // solo con sesión y solo a su dueño o a un administrador (shared/uploads.js). Sin
  // índice ni redirección de carpetas, y con Cache-Control private: no son contenido público.
  app.use(
    UPLOADS_URL_PREFIX,
    requireAuth,
    requirePhotoAccess,
    express.static(uploadsRoot(), {
      index: false,
      redirect: false,
      cacheControl: false,
      setHeaders: (res) => res.setHeader('Cache-Control', 'private, no-cache'),
    }),
  );

  // Routers de los módulos (acc, red, gps, via, veh, adm y ntf).
  app.use('/api/v1', accRouter());
  app.use('/api/v1', redRouter());
  app.use('/api/v1/admin', redAdminRouter());
  app.use('/api/v1/driver', driverGpsRouter);
  app.use('/api/v1/driver', driverVehRouter);
  app.use('/api/v1', liveRouter);
  app.use('/api/v1/admin', liveAdminRouter);
  app.use('/api/v1', viaRouter);
  app.use('/api/v1/admin', admRouter());
  app.use('/api/v1', ntfRouter);

  app.use(notFound);
  app.use(errorHandler);
  return app;
}
