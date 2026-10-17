import { Router } from 'express';
import { validate } from '../../middlewares/validate.js';
import { requireAuth, requireRole } from '../../middlewares/auth.js';
import { rateLimit } from '../../shared/rateLimit.js';
import { schemas } from './schemas.js';
import { getLine, listLines, reactivateLine, suspendLine } from './lines.service.js';
import { getStop, listStops } from './stops.service.js';
import { search } from './search.service.js';
import { recalculateRoute } from './routes.service.js';

// Consulta pública de la red (RED-01, RED-02, C34, C38, C39): no requiere
// sesión; los usuarios e invitados la usan igual.
export function redRouter() {
  const router = Router();

  router.get('/lines', async (_req, res, next) => {
    try {
      res.json(await listLines());
    } catch (err) {
      next(err);
    }
  });

  router.get('/lines/:id', async (req, res, next) => {
    try {
      res.json(await getLine(Number(req.params.id)));
    } catch (err) {
      next(err);
    }
  });

  router.get('/stops', validate({ query: schemas.stopsQuery }), async (req, res, next) => {
    try {
      res.json(await listStops(req.validated.query));
    } catch (err) {
      next(err);
    }
  });

  router.get('/stops/:id', async (req, res, next) => {
    try {
      res.json(await getStop(Number(req.params.id)));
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

  router.post(
    '/lines/:id/suspend',
    validate({ body: schemas.suspendLine }),
    async (req, res, next) => {
      try {
        const line = await suspendLine(Number(req.params.id), req.validated.body);
        res.json(line);
      } catch (err) {
        next(err);
      }
    },
  );

  router.post('/lines/:id/reactivate', async (req, res, next) => {
    try {
      const line = await reactivateLine(Number(req.params.id));
      res.json(line);
    } catch (err) {
      next(err);
    }
  });

  router.post('/routes/:id/recalculate', async (req, res, next) => {
    try {
      const route = await recalculateRoute(Number(req.params.id));
      res.json(route);
    } catch (err) {
      next(err);
    }
  });

  return router;
}
