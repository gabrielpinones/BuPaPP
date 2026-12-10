import { Router } from 'express';
import { validate } from '../../middlewares/validate.js';
import { requireAuth, requireRole } from '../../middlewares/auth.js';
import { rateLimit } from '../../shared/rateLimit.js';
import { NETWORK_RATE_LIMIT } from '../../config/constants.js';
import { schemas } from './schemas.js';
import { getLine, listLines, reactivateLine, suspendLine } from './lines.service.js';
import { getStop, listStops } from './stops.service.js';
import { search } from './search.service.js';
import { recalculateRoute } from './routes.service.js';
import { parseId } from '../../shared/params.js';

// Consulta pública de la red (RED-01, RED-02, C34, C38, C39): no requiere
// sesión; los usuarios e invitados la usan igual.
export function redRouter() {
  const router = Router();
  const networkLimiter = rateLimit({
    keyPrefix: 'network',
    maxRequests: NETWORK_RATE_LIMIT.MAX_REQUESTS,
  });

  router.get('/lines', networkLimiter, async (_req, res, next) => {
    try {
      res.json(await listLines());
    } catch (err) {
      next(err);
    }
  });

  router.get('/lines/:id', networkLimiter, async (req, res, next) => {
    try {
      res.json(await getLine(parseId(req.params.id)));
    } catch (err) {
      next(err);
    }
  });

  router.get(
    '/stops',
    networkLimiter,
    validate({ query: schemas.stopsQuery }),
    async (req, res, next) => {
      try {
        res.json(await listStops(req.validated.query));
      } catch (err) {
        next(err);
      }
    },
  );

  router.get('/stops/:id', networkLimiter, async (req, res, next) => {
    try {
      res.json(await getStop(parseId(req.params.id)));
    } catch (err) {
      next(err);
    }
  });

  router.get(
    '/search',
    rateLimit({ keyPrefix: 'search' }),
    validate({ query: schemas.searchQuery }),
    async (req, res, next) => {
      try {
        res.json(await search(req.validated.query.q));
      } catch (err) {
        next(err);
      }
    },
  );

  return router;
}

// Administración de la red propia de esta fase (C37, C35): suspensión y
// reactivación de líneas, y recálculo del trazado. La gestión completa del
// catálogo llega con el módulo ADM.
export function redAdminRouter() {
  const router = Router();
  router.use(requireAuth, requireRole('ADMIN'));

  // Lecturas del catálogo completo: incluyen lo desactivado, que la consulta pública oculta.
  const ALL_STATUSES = ['ACTIVE', 'SUSPENDED', 'INACTIVE'];
  router.get('/lines', async (_req, res, next) => {
    try {
      res.json(await listLines({ statuses: ALL_STATUSES }));
    } catch (err) {
      next(err);
    }
  });
  router.get('/lines/:id', async (req, res, next) => {
    try {
      res.json(await getLine(parseId(req.params.id), { statuses: ALL_STATUSES }));
    } catch (err) {
      next(err);
    }
  });
  router.get('/stops', async (_req, res, next) => {
    try {
      res.json(await listStops({ includeInactive: true }));
    } catch (err) {
      next(err);
    }
  });

  router.post(
    '/lines/:id/suspend',
    validate({ body: schemas.suspendLine }),
    async (req, res, next) => {
      try {
        const line = await suspendLine(parseId(req.params.id), req.validated.body);
        res.json(line);
      } catch (err) {
        next(err);
      }
    },
  );

  router.post('/lines/:id/reactivate', async (req, res, next) => {
    try {
      const line = await reactivateLine(parseId(req.params.id));
      res.json(line);
    } catch (err) {
      next(err);
    }
  });

  router.post('/routes/:id/recalculate', async (req, res, next) => {
    try {
      const route = await recalculateRoute(parseId(req.params.id));
      res.json(route);
    } catch (err) {
      next(err);
    }
  });

  return router;
}
