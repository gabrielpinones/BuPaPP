import { Router } from 'express';
import { validate } from '../../middlewares/validate.js';
import { schemas } from './schemas.js';
import * as service from './incidents.service.js';
import { parseId } from '../../shared/params.js';

// Incidencias y paraderos sin registro (ADM-04, ADM-05; C61, C73, C80).
export const incidentsRouter = Router();

incidentsRouter.get(
  '/incidents',
  validate({ query: schemas.listIncidentsQuery }),
  async (req, res, next) => {
    try {
      res.json(await service.listIncidents(req.validated.query));
    } catch (err) {
      next(err);
    }
  },
);

incidentsRouter.get('/incidents/:id', async (req, res, next) => {
  try {
    res.json(await service.getIncident(parseId(req.params.id)));
  } catch (err) {
    next(err);
  }
});

incidentsRouter.post(
  '/incidents/:id/review',
  validate({ body: schemas.reviewIncident }),
  async (req, res, next) => {
    try {
      res.json(
        await service.reviewIncident(parseId(req.params.id), req.validated.body, req.auth.user),
      );
    } catch (err) {
      next(err);
    }
  },
);

incidentsRouter.post(
  '/incidents/:id/resolve',
  validate({ body: schemas.reviewIncident }),
  async (req, res, next) => {
    try {
      res.json(
        await service.resolveIncident(parseId(req.params.id), req.validated.body, req.auth.user),
      );
    } catch (err) {
      next(err);
    }
  },
);

incidentsRouter.post('/incidents/:id/notify-drivers', async (req, res, next) => {
  try {
    res.json(await service.notifyDrivers(parseId(req.params.id), req.auth.user));
  } catch (err) {
    next(err);
  }
});

incidentsRouter.post('/incidents/:id/notify-passengers', async (req, res, next) => {
  try {
    res.json(await service.notifyPassengers(parseId(req.params.id), req.auth.user));
  } catch (err) {
    next(err);
  }
});

incidentsRouter.get(
  '/trip-stops/unregistered',
  validate({ query: schemas.pageQuery }),
  async (req, res, next) => {
    try {
      res.json(await service.listUnregisteredTripStops(req.validated.query));
    } catch (err) {
      next(err);
    }
  },
);

incidentsRouter.post('/trip-stops/:id/review', async (req, res, next) => {
  try {
    res.json(await service.reviewTripStop(parseId(req.params.id), req.auth.user));
  } catch (err) {
    next(err);
  }
});
