import { Router } from 'express';
import { validate } from '../../middlewares/validate.js';
import { schemas } from './schemas.js';
import { isForceRequested } from '../../shared/force.js';
import * as service from './vehicles.service.js';
import { parseId } from '../../shared/params.js';

// Vehículos (ADM-02; C45, C59, C70, C71).
export const vehiclesRouter = Router();

vehiclesRouter.get(
  '/vehicles',
  validate({ query: schemas.listVehiclesQuery }),
  async (req, res, next) => {
    try {
      res.json(await service.listVehicles(req.validated.query));
    } catch (err) {
      next(err);
    }
  },
);

vehiclesRouter.post(
  '/vehicles',
  validate({ body: schemas.createVehicle }),
  async (req, res, next) => {
    try {
      const vehicle = await service.createVehicle(req.validated.body);
      res.status(201).json(vehicle);
    } catch (err) {
      next(err);
    }
  },
);

vehiclesRouter.patch(
  '/vehicles/:id',
  validate({ body: schemas.updateVehicle }),
  async (req, res, next) => {
    try {
      res.json(
        await service.updateVehicle(
          parseId(req.params.id),
          req.validated.body,
          { force: isForceRequested(req) },
          req.auth.user,
        ),
      );
    } catch (err) {
      next(err);
    }
  },
);

vehiclesRouter.post('/vehicles/:id/regenerate-link-code', async (req, res, next) => {
  try {
    res.json(await service.regenerateLinkCode(parseId(req.params.id), req.auth.user));
  } catch (err) {
    next(err);
  }
});

vehiclesRouter.post(
  '/vehicles/:id/status',
  validate({ body: schemas.vehicleStatus }),
  async (req, res, next) => {
    try {
      res.json(
        await service.setVehicleStatus(parseId(req.params.id), req.validated.body, req.auth.user),
      );
    } catch (err) {
      next(err);
    }
  },
);

vehiclesRouter.get(
  '/vehicles/:id/status-changes',
  validate({ query: schemas.pageQuery }),
  async (req, res, next) => {
    try {
      res.json(await service.listStatusChanges(parseId(req.params.id), req.validated.query));
    } catch (err) {
      next(err);
    }
  },
);
