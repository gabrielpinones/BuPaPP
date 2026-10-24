import { Router } from 'express';
import * as service from './monitor.service.js';

// Monitoreo de la operación (ADM-04). La lista de posiciones es GET /admin/live.
export const monitorRouter = Router();

monitorRouter.get('/live/trips/:id', async (req, res, next) => {
  try {
    res.json(await service.tripMonitor(Number.parseInt(req.params.id, 10)));
  } catch (err) {
    next(err);
  }
});
