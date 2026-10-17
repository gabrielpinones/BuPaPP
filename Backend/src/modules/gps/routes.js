import { Router } from 'express';
import { validate } from '../../middlewares/validate.js';
import { requireAuth, requireRole } from '../../middlewares/auth.js';
import { schemas } from './schemas.js';
import * as gpsService from './service.js';

// GPS del conductor (C79): lotes de posiciones solo con un viaje en curso
// asignado al conductor autenticado.
export const driverGpsRouter = Router();

driverGpsRouter.post(
  '/trips/:id/locations',
  requireAuth,
  requireRole('DRIVER'),
  validate({ body: schemas.locations }),
  async (req, res, next) => {
    try {
      const result = await gpsService.submitLocations({
        user: req.auth.user,
        tripId: Number.parseInt(req.params.id, 10),
        locations: req.body.locations,
      });
      res.status(200).json(result);
    } catch (err) {
      next(err);
    }
  },
);
