import { Router } from 'express';
import * as service from './monitor.service.js';
import { parseId } from '../../shared/params.js';

// Monitoreo de la operación (ADM-04). La lista de posiciones es GET /admin/live.
export const monitorRouter = Router();

monitorRouter.get('/live/trips/:id', async (req, res, next) => {
  try {
    res.json(await service.tripMonitor(parseId(req.params.id)));
  } catch (err) {
    next(err);
  }
});
