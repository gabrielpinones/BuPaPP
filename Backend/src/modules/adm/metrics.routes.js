import { Router } from 'express';
import { validate } from '../../middlewares/validate.js';
import { schemas } from './schemas.js';
import * as service from './metrics.service.js';

// Métricas del monitoreo (C78), resumen del panel web y configuración operativa (C74).
export const metricsRouter = Router();

metricsRouter.get('/metrics', validate({ query: schemas.metricsQuery }), async (req, res, next) => {
  try {
    res.json(await service.metrics(req.validated.query));
  } catch (err) {
    next(err);
  }
});

metricsRouter.get('/stats/overview', async (_req, res, next) => {
  try {
    res.json(await service.overview());
  } catch (err) {
    next(err);
  }
});

metricsRouter.get('/operation-settings', async (_req, res, next) => {
  try {
    res.json(await service.getOperationSettings());
  } catch (err) {
    next(err);
  }
});

metricsRouter.put(
  '/operation-settings',
  validate({ body: schemas.updateSettings }),
  async (req, res, next) => {
    try {
      res.json(await service.updateOperationSettings(req.validated.body, req.auth.user));
    } catch (err) {
      next(err);
    }
  },
);
